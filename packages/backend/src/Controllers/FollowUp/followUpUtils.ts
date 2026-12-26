import { createHash } from 'crypto';
import { Gone, NotFound } from '@curveball/http-errors';
import { NoResultError } from 'kysely';
import { Account } from '@equal-vote/star-vote-shared/domain_model/Account';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { FollowUp, FollowUpForm } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Quote } from '@equal-vote/star-vote-shared/domain_model/Quote';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import ServiceLocator from '../../ServiceLocator';
import { ILoggingContext } from '../../Services/Logging/ILogger';

// Everything a link's token gives access to
export interface FollowUpAccess {
    followUp: FollowUp;
    election: Election;
    // The user id of the election's current owner, or null if they have no login and so no Account.
    // The Follow-up doesn't store it, because the owner can change.
    accountId: Uid | null;
    account: Account | null; // also null if nothing was saved for it yet
    hasQuotes: boolean; // whether that Account has any, from this Follow-up or not
    quotes: Quote[]; // the ones from this Follow-up, including deleted ones
}

export async function findElection(election_id: Uid, ctx: ILoggingContext): Promise<Election | null> {
    try {
        return await ServiceLocator.electionsDb().getElectionByID(election_id, ctx);
    } catch (err) {
        if (err instanceof NoResultError) return null;
        throw err;
    }
}

// The only way from a token to a Follow-up. Every route that takes a token must start here.
export async function expectFollowUpAccess(token: string, ctx: ILoggingContext): Promise<FollowUpAccess> {
    // Anything that isn't shaped like a token can't match one, and Postgres throws on some characters
    const followUp = /^\w+$/.test(token) ? await ServiceLocator.followUpsDb().getByToken(token, ctx) : null;
    if (!followUp?.election_id) throw new NotFound('Link not found');
    const election = await findElection(followUp.election_id, ctx);
    if (!election) throw new Gone('This election was deleted');
    const accountId = ownerHasLogin(election) ? election.owner_id : null;
    const [account, hasQuotes, quotes] = await Promise.all([
        accountId ? ServiceLocator.accountsDb().getByUserId(accountId, ctx) : null,
        accountId ? ServiceLocator.quotesDb().accountHasQuotes(accountId, ctx) : false,
        ServiceLocator.quotesDb().getByFollowUpId(followUp.follow_up_id, ctx),
    ]);
    return { followUp, election, accountId, account, hasQuotes, quotes };
}

// Everything the form edits. Fields are listed one by one, so that private ones can't get out.
function editableContent({ followUp, account, quotes }: FollowUpAccess): Pick<FollowUpForm, 'answers' | 'quotes'> {
    const { consent_basic_info, consent_ballots, case_study_interest, private_feedback } = followUp;
    const { show_organization = null, organization_name = null, logo = null } = account ?? {};
    return {
        answers: { show_organization, organization_name, logo, consent_basic_info, consent_ballots, case_study_interest, private_feedback },
        quotes: quotes.filter(quote => !quote.deleted).map(({ quote_id, quote_text, author_name, author_title, author_photo }) =>
            ({ quote_id, quote_text, author_name, author_title, author_photo })),
    };
}

// Changes whenever anything the form edits does, and when the election gets another owner, whose Account is a different
// one. It leaves out the rest, like the email being recorded as sent or staff approving a quote, so that it doesn't
// make an open page's save fail. Hashed because the owner's id isn't for whoever has the link.
export function formVersion(access: FollowUpAccess): string {
    return createHash('sha256')
        .update(JSON.stringify([access.election.owner_id, editableContent(access)]))
        .digest('hex');
}

export function toForm(access: FollowUpAccess): FollowUpForm {
    return {
        ...editableContent(access),
        election_title: access.election.title,
        results_are_public: access.election.settings.public_results === true,
        has_quotes: access.hasQuotes,
        version: formVersion(access),
    };
}

// Keycloak user ids are UUIDs. Any other owner_id is a temporary visitor's ("v-..."), a placeholder or missing.
export function ownerHasLogin(election: Pick<Election, 'owner_id'>): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(election.owner_id ?? '');
}

export function followUpUrl(followUp: FollowUp): string {
    return `${ServiceLocator.globalData().mainUrl}/follow_up/${followUp.token}`;
}

// Creates the election's Follow-up if it doesn't have one yet, and returns its private link.
export async function createFollowUpLink(election_id: Uid, ctx: ILoggingContext): Promise<string> {
    const election = await findElection(election_id, ctx);
    if (!election) throw new Error(`Election ${election_id} was not found`);
    if (!ownerHasLogin(election)) throw new Error(`The owner of election ${election_id} has no login, so there would be no Account to edit`);
    return followUpUrl(await ServiceLocator.followUpsDb().findOrCreateForElection(election_id, 'follow_up_link script', ctx));
}
