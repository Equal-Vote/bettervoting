import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { getErrorMessage } from '../../errorUtils';
import ServiceLocator from '../../ServiceLocator';
import { FollowUpRequest } from '../../Services/Email/EmailTemplates';
import { Imsg } from '../../Services/Email/IEmail';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import Logger from '../../Services/Logging/Logger';
import { findElection, followUpUrl } from './followUpUtils';

export const FOLLOW_UP_EMAIL_QUEUE = 'followUpEmailEvent';

const DAY_MS = 24 * 60 * 60 * 1000;
const DELAY_AFTER_END_MS = 2 * DAY_MS;
const MIN_BALLOTS = 10;
const MIN_DAYS_BETWEEN_EMAILS = 27;
const MAX_EMAILS_WITHOUT_FORM = 3;
const UPDATED_BY = 'follow-up email';
const ALREADY_SENT = 'it was already sent';

export interface FollowUpEmailEvent {
    election_id: Uid;
}

// The email's own unsubscribe group, which is also its on/off switch: null means nothing is scheduled or sent.
// Anything but a number, like the placeholder in a sample file, counts as not set.
function unsubscribeGroup(ctx: ILoggingContext): number | null {
    const value = process.env.SENDGRID_FOLLOW_UP_GROUP_ID?.trim() ?? '';
    if (/^[1-9]\d*$/.test(value)) return Number(value);
    if (value) Logger.warn(ctx, 'Follow-up emails are off: SENDGRID_FOLLOW_UP_GROUP_ID is not a number');
    return null;
}

// Never throws, so it can't make finalizing fail
export async function scheduleFollowUpEmail(election: Election, ctx: ILoggingContext): Promise<void> {
    try {
        if (!election.end_time || unsubscribeGroup(ctx) === null) return;
        const event: FollowUpEmailEvent = { election_id: election.election_id };
        await (await ServiceLocator.eventQueue()).publish(FOLLOW_UP_EMAIL_QUEUE, event, {
            startAfter: new Date(new Date(election.end_time).getTime() + DELAY_AFTER_END_MS),
            // Safe because the send is recorded first. The waits double from about a minute, for a day or so in total,
            // to outlast Keycloak being down.
            retryLimit: 10,
            retryDelay: 60,
            retryBackoff: true,
        });
    } catch (err: unknown) {
        Logger.error(ctx, `Could not schedule the follow-up email of election ${election.election_id}: ${getErrorMessage(err)}`);
    }
}

interface Recipient {
    user_id: Uid;
    email: string;
}

// Why this election is skipped, or null if it isn't.
// Don't require the state to be 'closed': it's only updated when someone opens the election, so one that ended can
// still be stored as 'open' or 'finalized'.
function electionSkipReason(election: Election): string | null {
    if (election.state === 'draft') return 'it is a draft';
    if (election.state === 'archived') return 'it is archived';
    if (election.ballot_source === 'prior_election') return 'it was imported';
    if (election.public_archive_id != null) return 'it is a public archive copy';
    if (!election.end_time) return 'it has no end date';
    return null;
}

// Who to email about this election, or the reason to skip it. A skipped election isn't recorded or tried again.
// How often an owner is emailed is checked later, in recordEmail. Both run when the job does, not when it's scheduled.
// The reason is logged, so it must not contain an email address.
// Throws if we couldn't find out, e.g. because Keycloak is unreachable, so that the job is retried.
async function chooseRecipient(election: Election, ctx: ILoggingContext): Promise<Recipient | { skip: string }> {
    const electionReason = electionSkipReason(election);
    if (electionReason) return { skip: electionReason };
    if (await ServiceLocator.ballotsDb().countSubmittedBallots(election.election_id, ctx) < MIN_BALLOTS) {
        return { skip: `it has fewer than ${MIN_BALLOTS} ballots` };
    }

    const user_id = election.owner_id;
    const user = user_id ? await ServiceLocator.keycloakService().getUserEmail(user_id, ctx) : null;
    if (!user_id || !user?.email) return { skip: 'its owner has no account or no email address' };
    // The link can edit the owner's Account, so it only goes to an address that is known to be theirs
    if (!user.emailVerified) return { skip: "its owner's email is unverified" };
    return { user_id, email: user.email };
}

// Records the email as sent and returns it for sending, or the reason to skip it, in which case nothing is stored.
// Jobs for the same owner take turns here, so a second one always sees the first one's email. Inside the transaction,
// only use trx, and never call another service: it holds a database connection, and other jobs may be waiting for it.
async function recordEmail(election: Election, { user_id, email }: Recipient, groupId: number, ctx: ILoggingContext) {
    const followUpsDb = ServiceLocator.followUpsDb();
    return ServiceLocator.database().transaction().execute(async (trx): Promise<{ message: Imsg } | { skip: string }> => {
        await followUpsDb.lockEmailsTo(user_id, ctx, trx);
        const { emails, saved_form } = await followUpsDb.getEmailHistory(user_id, ctx, trx);
        const now = Date.now();
        // First, so that a retry gives the right reason
        if (emails.some(({ election_id }) => election_id === election.election_id)) return { skip: ALREADY_SENT };
        if (saved_form) return { skip: 'its owner already saved a form' };
        if (emails.length >= MAX_EMAILS_WITHOUT_FORM) return { skip: `its owner got ${emails.length} emails and never saved a form` };
        if (emails.some(({ sent_date }) => now - Date.parse(sent_date) < MIN_DAYS_BETWEEN_EMAILS * DAY_MS)) {
            return { skip: `its owner was emailed less than ${MIN_DAYS_BETWEEN_EMAILS} days ago` };
        }

        const followUp = await followUpsDb.findOrCreateForElection(election.election_id, UPDATED_BY, ctx, trx);
        // To an earlier owner
        if (followUp.email_sent_date) return { skip: ALREADY_SENT };
        const message = FollowUpRequest(election.title, email, followUpUrl(followUp), groupId);
        // Throws if the Follow-up changed since it was read, and the job is retried
        await followUpsDb.save(followUp, { email_sent_date: new Date(now).toISOString(), email_sent_to: user_id }, { updated_by: UPDATED_BY }, ctx, trx);
        return { message };
    });
}

// Until the send is recorded, every failure throws and the job is retried. After that nothing does: a retry would
// find it recorded and stop, so an email that fails to send is lost rather than sent twice.
async function sendFollowUpEmail(election_id: Uid, ctx: ILoggingContext): Promise<void> {
    const skip = (reason: string) => Logger.info(ctx, `No follow-up email for election ${election_id}: ${reason}`);

    const groupId = unsubscribeGroup(ctx);
    if (groupId === null) return skip('follow-up emails are off');
    const election = await findElection(election_id, ctx);
    if (!election) return skip('it was deleted');
    const recipient = await chooseRecipient(election, ctx);
    if ('skip' in recipient) return skip(recipient.skip);

    const recorded = await recordEmail(election, recipient, groupId, ctx);
    if ('skip' in recorded) return skip(recorded.skip);

    try {
        await ServiceLocator.emailService().sendEmails([recorded.message]);
        Logger.info(ctx, `Sent the follow-up email for election ${election_id}`);
        // No 'sent' row in emailEventsDB: its events are shown to election admins as a voter's email history.
        // Without one, the SendGrid webhook ignores this email's events.
    } catch (err: unknown) {
        // Only the message: the error itself can hold the whole email and our API key
        Logger.error(ctx, `The follow-up email for election ${election_id} is lost, because sending it failed: ${getErrorMessage(err)}`);
    }
}

export async function handleFollowUpEmailEvent(job: { id: string; data: FollowUpEmailEvent }): Promise<void> {
    const ctx = Logger.createContext(`followUpEmail ${job.id}`);
    try {
        await sendFollowUpEmail(job.data.election_id, ctx);
    } catch (err: unknown) {
        const message = `Follow-up email job for election ${job.data.election_id} failed: ${getErrorMessage(err)}`;
        Logger.error(ctx, message);
        // A new error, because pg-boss stores every property of it, and a Postgres error's can include the token
        throw new Error(message);
    }
}
