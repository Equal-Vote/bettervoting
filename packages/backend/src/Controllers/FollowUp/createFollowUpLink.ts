import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import ServiceLocator from '../../ServiceLocator';
import { isKeycloakUserId } from '../../Services/Keycloak/isKeycloakUserId';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import { findElection, followUpUrl } from './followUpUtils';

// Creates the election's Follow-up if it doesn't have one yet, and returns its private link.
export async function createFollowUpLink(election_id: Uid, ctx: ILoggingContext): Promise<string> {
    const election = await findElection(election_id, ctx);
    if (!election) throw new Error(`Election ${election_id} was not found`);
    if (!isKeycloakUserId(election.owner_id)) throw new Error(`The owner of election ${election_id} has no login, so there would be no Account to edit`);
    return followUpUrl(await ServiceLocator.followUpsDb().findOrCreateForElection(election_id, 'follow_up_link script', ctx));
}
