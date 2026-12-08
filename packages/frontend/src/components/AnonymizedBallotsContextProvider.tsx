import { useContext } from 'react';
import { createContext } from 'react';
import { useGetAnonymizedBallots } from '../hooks/useAPI';
import { AnonymizedBallot } from '@equal-vote/star-vote-shared/domain_model/Ballot';
import { Score } from '@equal-vote/star-vote-shared/domain_model/Score';
import useRace from './RaceContextProvider';
import { Vote } from '@equal-vote/star-vote-shared/domain_model/Vote';
import { Race } from '@equal-vote/star-vote-shared/domain_model/Race';

export interface IAnonymizedBallotsContext {
    ballots: AnonymizedBallot[] | null,
    fetchBallots: () => void,
    ballotsForRace: () => Score[][],
    ballotsForRaceWithMeta: () => Vote[],
}

export const AnonymizedBallotsContext = createContext<IAnonymizedBallotsContext >({
    ballots: null,
    fetchBallots: () => {},
    ballotsForRace: () => [],
    ballotsForRaceWithMeta: () => []
})

interface AnonymizedBallotsContextProviderProps {
    id: string,
    children: React.ReactNode
}

// The results widgets built on these ballots look candidates up in the tabulated
// results, where a withdrawn candidate doesn't exist. Drop their scores here so
// every widget sees the same ballots the tabulator did.
const withoutWithdrawn = (race: Race, vote: Vote): Vote => {
    const withdrawn = race.candidates.filter(c => c.withdrawn).map(c => c.candidate_id);
    if (withdrawn.length === 0) return vote;
    return {...vote, scores: vote.scores.filter(s => !withdrawn.includes(s.candidate_id))};
}

export const AnonymizedBallotsContextProvider = ({ id, children }: AnonymizedBallotsContextProviderProps) => {
    const { data, isPending, makeRequest: fetchData } = useGetAnonymizedBallots(id)

    return (<AnonymizedBallotsContext.Provider
        value={{
            ballots: data?.ballots ?? null,
            fetchBallots: async () => {
                if(!data && !isPending) fetchData()
            },
            ballotsForRace: () => {
                const {race} = useRace();
                return data?.ballots
                    .map(b =>
                        b.votes
                        .filter(v => v.race_id == race.race_id)
                        .map(v => withoutWithdrawn(race, v))
                        .filter(v => v.overvote_rank > 0 || v.scores.some(s => s.score != null && s.score != undefined))
                        .map(v => v.scores)
                    )
                    .flat() ?? []
            },
            ballotsForRaceWithMeta: () => {
                const {race} = useRace();
                return data?.ballots
                    .map(b =>
                        b.votes
                        .filter(v => v.race_id == race.race_id)
                        .map(v => withoutWithdrawn(race, v))
                        .filter(v => v.overvote_rank > 0 || v.scores.some(s => s.score != null && s.score != undefined))
                    )
                    .flat() ?? []
            }
        }}>
        {children}
    </AnonymizedBallotsContext.Provider>
    )
}

export default function useAnonymizedBallots() {
    return useContext(AnonymizedBallotsContext);
}
