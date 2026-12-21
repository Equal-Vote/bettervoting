import { useMemo } from 'react';
import type { ElectionResults } from '@equal-vote/star-vote-shared/domain_model/ITabulators';
import type { Race } from '@equal-vote/star-vote-shared/domain_model/Race';
import { AnonymizedBallotsContext } from './AnonymizedBallotsContextProvider';
import { ElectionContextProvider } from './ElectionContextProvider';
import Results from './Election/Results/Results';
import { ExpandRaceDetailsByDefault } from './Election/Results/components/DetailExpander';

export interface SandboxCount {
    candidates: string[];
    nWinners: number;
    results: ElectionResults;
    rows: number[][];
}

// The Sandbox has one race and no stored election. Its tabulator uses the
// candidate names as IDs, even when the results are sorted into a new order.
function prepareDetails({ candidates, nWinners, results, rows }: SandboxCount) {
    const method = results.votingMethod;
    const race: Race = {
        race_id: 'sandbox',
        title: '',
        voting_method: method,
        num_winners: nWinners,
        candidates: candidates.map(name => ({ candidate_id: name, candidate_name: name })),
    };
    const ranked = method === 'IRV' || method === 'RankedRobin' || method === 'STV';
    const star = method === 'STAR' || method === 'STAR_PR';
    const votes = rows.map(row => ({
        race_id: race.race_id,
        scores: row.map((score, i) => ({
            candidate_id: candidates[i],
            score: ranked && score === 0 ? null : score,
        })),
    }));
    const ballots = votes.map((vote, i) => ({
        ballot_id: String(i), election_id: 'sandbox', precinct: null, votes: [vote],
    }));
    // Equal ratings across *all* choices are abstentions in the STAR count.
    // Keep genuine equal preferences between the two finalists.
    const scores = votes.filter((_, i) => !star || rows[i].some(s => s !== rows[i][0])).map(v => v.scores);
    return {
        race,
        context: {
            ballots,
            fetchBallots: () => {}, // All rows are already in memory.
            ballotsForRace: () => scores,
            ballotsForRaceWithMeta: () => votes,
        },
    };
}

export default function SandboxResults({ count }: { count: SandboxCount }) {
    const { race, context } = useMemo(() => prepareDetails(count), [count]);
    return (
        <ElectionContextProvider id={undefined} localElection={{
            title: '', frontend_url: '', owner_id: null, state: 'draft', ballot_source: 'prior_election',
            races: [race], settings: { voter_authentication: {}, term_type: 'election' },
        }}>
            <AnonymizedBallotsContext.Provider value={context}>
                <ExpandRaceDetailsByDefault.Provider value={true}>
                    <Results race={race} results={count.results} />
                </ExpandRaceDetailsByDefault.Provider>
            </AnonymizedBallotsContext.Provider>
        </ElectionContextProvider>
    );
}
