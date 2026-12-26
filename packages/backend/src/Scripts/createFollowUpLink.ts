// Prints the private follow-up link of an election. Anyone with the link can edit the answers behind it.
//
//   npm run follow_up_link -w @equal-vote/star-vote-backend -- <election_id>
//
// Running it again prints the same link. Needs a build, and uses DATABASE_URL and MAIN_URL.
import 'dotenv/config';
import { createFollowUpLink } from '../Controllers/FollowUp';
import { getErrorMessage } from '../errorUtils';
import ServiceLocator from '../ServiceLocator';
import Logger from '../Services/Logging/Logger';

async function main() {
    const election_id = process.argv[2];
    if (!election_id) throw new Error('Usage: npm run follow_up_link -w @equal-vote/star-vote-backend -- <election_id>');
    console.info(await createFollowUpLink(election_id, Logger.createContext('followUpLink')));
}

main()
    .catch((err: unknown) => {
        console.error(getErrorMessage(err));
        process.exitCode = 1;
    })
    .finally(() => ServiceLocator.database().destroy());
