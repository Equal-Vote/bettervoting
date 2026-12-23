import { candidate, irvCandidate, irvResults, irvRoundResults, irvSummaryData, keyedObject, rawVote, vote } from "@equal-vote/star-vote-shared/domain_model/ITabulators";

import { getSummaryData, makeAbstentionTest, makeBoundsTest, sortCandidates } from "./Util";
import { ElectionSettings } from "@equal-vote/star-vote-shared/domain_model/ElectionSettings";

// require()'d rather than imported: fraction.js's type declarations don't match how this
// file uses Fraction (mixing static/instance members), and require()'s implicit `any`
// papers over that mismatch. Reworking the typing is out of scope for a lint pass.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Fraction = require('fraction.js');

const DEBUG = false;

type weightedVote = {
    weight: typeof Fraction,
    vote: vote,
}

type candidateVoteList = {
    votes: weightedVote[],
    candidate: irvCandidate
}

export function IRV(candidates: candidate[], votes: rawVote[], nWinners = 1, electionSettings?:ElectionSettings) {
    return IRV_STV(candidates, votes, nWinners, electionSettings, false)
}

export function STV(candidates: candidate[], votes: rawVote[], nWinners = 1, electionSettings?:ElectionSettings) {
    return IRV_STV(candidates, votes, nWinners, electionSettings, true)
}

export function IRV_STV(candidates: candidate[], votes: rawVote[], nWinners = 1, electionSettings?:ElectionSettings, proportional = true) {

    const {tallyVotes, summaryData} = getSummaryData<irvCandidate, Omit<irvSummaryData, 'nExhaustedViaOverVote' | 'nExhaustedViaSkippedRank' | 'nExhaustedViaDuplicateRank'>>(
        candidates.map(c => ({...c, hareScores: []})), 
		votes,
        'ordinal',
        undefined,
		[
			makeBoundsTest(0, electionSettings?.max_rankings ?? Infinity), 
			makeAbstentionTest(),
		]
	);

    // Initialize output data structure
    const results: irvResults = {
        votingMethod: proportional? 'STV' : 'IRV',
        elected: [],
        tied: [],
        other: [],
        summaryData: summaryData,
        roundResults: [],
        exhaustedVoteCounts: [],
        tieBreakType: 'none',
        nExhaustedViaOvervote: 0,
        nExhaustedViaSkippedRank: 0,
        nExhaustedViaDuplicateRank: 0,
    }

    let remainingCandidates = [...summaryData.candidates]
    const activeVotes: vote[] = tallyVotes;

    const weightedVotes: weightedVote[] = activeVotes.map(vote => ({ weight: Fraction(1), vote: vote }))

    // Initialize candidate vote pools to empty arrays
    const candidateVoteLists: keyedObject<candidateVoteList> = Object.fromEntries(summaryData.candidates.map(c => [c.id, {
        candidate: c, 
        votes: [] as weightedVote[]
    }]))

    // Initial vote distribution, moves weighted votes into the appropriate candidate pools 
    distributeVotes(remainingCandidates, candidateVoteLists, weightedVotes, results, electionSettings)

    // Set quota based on number of winners and if its proportional
    let quota: typeof Fraction = 0;
    if (proportional) {
        quota = Math.floor(activeVotes.length/(nWinners + 1) + 1)
    } else {
        quota = Math.floor(activeVotes.length/2 + 1)
    }

    // Stop once every candidate has been eliminated. When no active votes remain
    // nobody can reach the quota, so each round eliminates one more candidate until
    // the pool is empty and there is nothing left to seat. STV never gets here: the
    // branch below seats the survivors as soon as they can fill the remaining seats.
    while (results.elected.length < nWinners && remainingCandidates.length > 0) {

        if (DEBUG) console.log("IRV Round");

        const roundResults: irvRoundResults = {
            winners: [],
            runner_up: [],
            tied: [],
            tieBreakType: 'none',
            eliminated: [],
            logs: [],
        }

        summaryData.candidates.forEach(c => {
            c.hareScores.push(addWeightedVotes(candidateVoteLists[c.id].votes))
        });
        sortCandidates(remainingCandidates, 'hareScores')

        // get max number of votes

        const topCandidate = remainingCandidates[0];
        const maxVotes: typeof Fraction = (topCandidate.hareScores.at(-1) as typeof Fraction);
        const nActiveVotes: typeof Fraction = remainingCandidates.reduce((sum, c) => sum.add(c.hareScores.at(-1)), new Fraction(0));
        if (!proportional) {
            quota = Math.floor(nActiveVotes /2 + 1)
        }

        results.exhaustedVoteCounts.push(tallyVotes.length - nActiveVotes.valueOf() - quota*results.elected.length)

        if (maxVotes.compare(quota) >= 0) {
            // candidate meets the threshold
            // add winner, remove from remaining candidates
            if(remainingCandidates.length > 1 && maxVotes.equals(remainingCandidates[1].hareScores.at(-1) as typeof Fraction)){
                results.tieBreakType = 'random';
            }
            results.elected.push(topCandidate)
            roundResults.winners.push(topCandidate)
            if (DEBUG) console.log("winner", topCandidate);

            if (proportional) {
                remainingCandidates.shift(); // remove top
                const fractionalSurplus = new Fraction(maxVotes.sub(quota)).div(maxVotes)
                const winningCandidateVotes = candidateVoteLists[topCandidate.id].votes;
                candidateVoteLists[topCandidate.id].votes = []
                winningCandidateVotes.forEach(vote => {
                    vote.weight = vote.weight.mul(fractionalSurplus).floor(5)
                })
                distributeVotes(remainingCandidates, candidateVoteLists, winningCandidateVotes, results, electionSettings)
            }
            else {
                // Reset candidate pool and remove elected candidates
                remainingCandidates = summaryData.candidates.filter(c => !results.elected.includes(c))

                // Reset candidate vote counts and redistribute votes
                Object.entries(candidateVoteLists).forEach(([_, c]) => c.votes = [])
                distributeVotes(remainingCandidates, candidateVoteLists, weightedVotes, results, electionSettings)
            }
        }
        else if ( proportional && remainingCandidates.length <= (nWinners - results.elected.length)) {
            // If number of candidates remaining can fill seats, elect them and end election
            // Only used in proportional as order can matter in block 
            results.elected.push(...remainingCandidates)
            roundResults.winners.push(...remainingCandidates)
        }
        else {
            // find candidate with least votes and remove from remaining candidates
            const eliminatedCandidate = remainingCandidates.pop() as irvCandidate;
            if(remainingCandidates.length == 1 && (eliminatedCandidate.hareScores.at(-1) as typeof Fraction).equals(remainingCandidates[0].hareScores.at(-1) as typeof Fraction)){
                results.tieBreakType = 'random';
            }
            const eliminatedCandidateVotes = candidateVoteLists[eliminatedCandidate.id].votes;
            candidateVoteLists[eliminatedCandidate.id].votes = []
            distributeVotes(remainingCandidates, candidateVoteLists, eliminatedCandidateVotes, results, electionSettings)
            if (DEBUG) console.log("eliminate", JSON.stringify(eliminatedCandidate));
            roundResults.eliminated.push(eliminatedCandidate)
        }

        results.roundResults.push(roundResults)
    }

    // HACK: If we add an early return we might miss this logic
    results.summaryData.candidates.forEach(c => c.hareScores = c.hareScores.map(h => h.valueOf()));
    sortCandidates(summaryData.candidates, 'hareScores', results.roundResults)

    return results
}

function addWeightedVotes(weightedVotes: weightedVote[]): typeof Fraction {
    let voteTotal = new Fraction(0)
    weightedVotes.forEach(vote => {
        voteTotal = voteTotal.add(vote.weight)
    })
    return voteTotal
}

// The rank at which a ballot stops counting because of an overvote, or 0 if it has none.
//
// An overvote is two or more candidates at the same rank. Uploaded ballots can carry it
// as overvote_rank; ballots cast on the site carry it as equal ranks in the marks. Both
// mean the same thing, so the ballot stops at whichever comes first. Without the second
// check an equal ranking would silently count for one of the tied candidates.
function getOvervoteRank(v: vote): number {
    let overvoteRank = v.overvote_rank && v.overvote_rank > 0 ? v.overvote_rank : 0;
    const seen = new Set<number>();
    for (const rank of Object.values(v.marks)) {
        if (!rank || rank <= 0) continue; // unranked
        if (seen.has(rank) && (overvoteRank === 0 || rank < overvoteRank)) overvoteRank = rank;
        seen.add(rank);
    }
    return overvoteRank;
}

function distributeVotes(remainingCandidates: irvCandidate[], candidateVotes: keyedObject<candidateVoteList>, votesToDistribute: weightedVote[], results: irvResults, electionSettings?: ElectionSettings) {
    // No candidates left to receive votes (ex. surplus redistribution after the
    // last remaining candidate wins the final seat), so all ballots are exhausted
    if (remainingCandidates.length === 0) {
        votesToDistribute.splice(0, votesToDistribute.length);
        return;
    }

    // we'll remove as votes get exhausted, hence the backwards iteration
    for(let i = votesToDistribute.length-1; i >= 0; i--){
        const ballot = votesToDistribute[i];
        const v = ballot.vote;

        const mapZero = (n: number) => n == 0 ? Infinity : n;
        const topCandidate = remainingCandidates.reduce((top, c) => mapZero(v.marks[top.id]) < mapZero(v.marks[c.id])? top : c)
        const overvoteRank = getOvervoteRank(v);
        const topRemainingRank: number = (overvoteRank && v.marks[topCandidate.id] > overvoteRank) ? overvoteRank : v.marks[topCandidate.id];

        const prevTopRank = Object.entries(v.marks).reduce((prevTopRank, [_, rank]) => {
            if(rank == 0 || rank >= topRemainingRank) return prevTopRank;
            return Math.max(prevTopRank, rank);
        }, 0); // 0 as default to we can catch front skips

        // TODO: get "2" from election settings
        const exhaustedViaSkippedRankings = (topRemainingRank - prevTopRank) > (electionSettings?.exhaust_on_N_repeated_skipped_marks ?? 9999);
        const exhaustedViaOvervote = !exhaustedViaSkippedRankings && overvoteRank && topRemainingRank == overvoteRank;
        if (topRemainingRank === 0 || exhaustedViaOvervote || exhaustedViaSkippedRankings) {
            if(exhaustedViaSkippedRankings) results.nExhaustedViaSkippedRank++;
            if(exhaustedViaOvervote) results.nExhaustedViaOvervote++;

            // ballot is exhausted
            votesToDistribute.splice(i,1);
        } else {
            // give vote to top rank candidate
            candidateVotes[topCandidate.id].votes.push(ballot)
        }
    }
}
