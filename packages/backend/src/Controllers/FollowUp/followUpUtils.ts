import { Gone, NotFound } from '@curveball/http-errors';
import { NoResultError } from 'kysely';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { FollowUp, FollowUpForm } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import ServiceLocator from '../../ServiceLocator';
import { ILoggingContext } from '../../Services/Logging/ILogger';

// Everything a link's token gives access to. The Account isn't stored on the Follow-up: it's the one of
// election.owner_id, which can change.
export interface FollowUpAccess {
    followUp: FollowUp;
    election: Election;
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
    return { followUp, election };
}

// Changes whenever anything the form shows was saved, by anyone. It must cover every record the form edits.
export function formVersion({ followUp }: FollowUpAccess): string {
    return followUp.update_date;
}

export function toForm(access: FollowUpAccess): FollowUpForm {
    const { case_study_interest, private_feedback } = access.followUp;
    return {
        answers: { case_study_interest, private_feedback },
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
