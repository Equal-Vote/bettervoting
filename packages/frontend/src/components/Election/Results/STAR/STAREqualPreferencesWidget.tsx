import { Box, Typography } from "@mui/material";
import useElection from "~/components/ElectionContextProvider";
import useRace from "~/components/RaceContextProvider";
import ResultsBarChart from "../components/ResultsBarChart"
import Widget from "../components/Widget"
import useAnonymizedBallots from "~/components/AnonymizedBallotsContextProvider";
import { candidate, starResults } from "@equal-vote/star-vote-shared/domain_model/ITabulators";

// One "equal support" histogram per seat. Single-winner STAR has one roundResults
// entry; Bloc STAR (STAR with num_winners > 1) has one per seat, each with its own
// runoff pair, so the histogram has to be counted again for every seat.
const STAREqualPreferencesWidget = () => {
    const {t} = useElection();
    const {results} = useRace();
    const {ballotsForRace} = useAnonymizedBallots();
    const { roundResults, summaryData } = results as starResults;
    const ballots = ballotsForRace();

    const countEqualPreferences = (frontRunners: [candidate, candidate]) => {
        const equalPreferences = new Array(6).fill(0);
        ballots.forEach(scores => {
            // As in Star.ts, a ballot scoring every choice equally abstains.
            // A counted ballot can still give both finalists the same score.
            if (scores.every(s => (s.score ?? 0) === (scores[0].score ?? 0))) return;
            if (scores.some(s => s.score != null && (s.score < 0 || s.score > 5))) return;
            const [left, right] = frontRunners.map(c => scores.find(s => s.candidate_id === c.id)?.score ?? 0);
            if (left === right) equalPreferences[left]++;
        })
        return equalPreferences;
    }

    return <Widget title={t('results.star.equal_preferences_title')} wide>
        {roundResults.map((round, r) => {
            const winner = round.winners[0];
            const runnerUp = round.runner_up[0];
            const counts = runnerUp ? countEqualPreferences([winner, runnerUp]) : [];
            const total = counts.reduce((sum, count) => sum + count, 0);
            // Never present a distribution that disagrees with the runoff table.
            const expected = runnerUp && summaryData.nTallyVotes
                - winner.votesPreferredOver[runnerUp.id] - runnerUp.votesPreferredOver[winner.id];
            return <Box key={r} sx={{width: '100%'}}>
                {roundResults.length > 1 &&
                    <Typography variant="h4">{t('results.star.seat_heading', {n: r + 1})}</Typography>}
                {!runnerUp ? (
                    <Typography>{t('results.single_candidate_result', {name: winner.name})}</Typography>
                ) : total !== expected ? (
                    <Typography>{t('results.star.equal_preferences_unavailable')}</Typography>
                ) : <>
                    <Typography>{t('results.star.equal_preferences_pair', {
                        winner: winner.name, runner_up: runnerUp.name, count: total,
                    })}</Typography>
                    {total > 0 && <ResultsBarChart
                        data={counts.map((count, i) => ({name: `${i} ⭐`, count})).reverse()}
                        xKey="count" percentage
                    />}
                </>}
            </Box>
        })}
    </Widget>
}

export default STAREqualPreferencesWidget;
