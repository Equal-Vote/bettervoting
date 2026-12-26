import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { getErrorMessage } from '../../errorUtils';
import ServiceLocator from '../../ServiceLocator';
import { FollowUpRequest } from '../../Services/Email/EmailTemplates';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import Logger from '../../Services/Logging/Logger';
import { findElection, followUpUrl } from './followUpUtils';

export const FOLLOW_UP_EMAIL_QUEUE = 'followUpEmailEvent';

const DELAY_AFTER_END_MS = 2 * 24 * 60 * 60 * 1000;
const UPDATED_BY = 'follow-up email';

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

// Who to email about this election, or the reason to skip it. A skipped election isn't recorded or tried again.
// The rules for who gets the email and how often (#1906) belong here: it's checked when the job runs, before anything
// is stored. The reason is logged, so it must not contain an email address.
// Throws if we couldn't find out, e.g. because Keycloak is unreachable, so that the job is retried.
async function chooseRecipient(election: Election, ctx: ILoggingContext): Promise<Recipient | { skip: string }> {
    const user_id = election.owner_id;
    const user = user_id ? await ServiceLocator.keycloakService().getUserEmail(user_id, ctx) : null;
    if (!user_id || !user?.email) return { skip: 'its owner has no account or no email address' };
    return { user_id, email: user.email };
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

    const followUp = await ServiceLocator.followUpsDb().findOrCreateForElection(election_id, UPDATED_BY, ctx);
    if (followUp.email_sent_date) return skip('it was already sent');
    const message = FollowUpRequest(election.title, recipient.email, followUpUrl(followUp), groupId);
    // If two runs get here at once, this throws for one of them
    await ServiceLocator.followUpsDb().save(followUp, {
        email_sent_date: new Date().toISOString(),
        email_sent_to: recipient.user_id,
    }, { updated_by: UPDATED_BY }, ctx);

    try {
        await ServiceLocator.emailService().sendEmails([message]);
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
