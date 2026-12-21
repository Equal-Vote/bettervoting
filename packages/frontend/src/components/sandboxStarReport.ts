import type { starCandidate, starResults, tabulatorLog } from '@equal-vote/star-vote-shared/domain_model/ITabulators';

const list = new Intl.ListFormat('en');
const stars = (n: number) => `${n} ${n === 1 ? 'star' : 'stars'}`;

// Describe only the steps returned by the Sandbox. A scoring tie can choose
// the second finalist without the actual runoff ever being tied.
function describeStep(log: tabulatorLog): string {
    if (typeof log === 'string') return log;
    const names = Array.isArray(log.names) ? list.format(log.names) : '';
    switch (log.key) {
        case 'tabulation_logs.star.score_tied':
            return `${names} tied at ${stars(Number(log.score))} each.`;
        case 'tabulation_logs.star.pairwise_too_many_candidates':
            return 'More than two choices tied. BetterVoting compares five-star ratings next.';
        case 'tabulation_logs.star.pairwise_tied':
            return `Head to head, ${names} tied at ${log.votes} each.`;
        case 'tabulation_logs.star.pairwise_advance_to_runoff':
            return `${log.winner} beat ${log.runner_up} head to head, ${log.winner_votes}–${log.runner_up_votes}.`;
        case 'tabulation_logs.star.five_star_first':
        case 'tabulation_logs.star.five_star_second':
            return `${log.name} advanced with the most five-star ratings (${log.votes}).`;
        case 'tabulation_logs.star.five_star_tied':
            return `${names} each received ${log.votes} five-star ratings.`;
        case 'tabulation_logs.star.random_first':
        case 'tabulation_logs.star.random_second':
            return `The Sandbox used candidate order to advance ${log.name}.`;
        case 'tabulation_logs.star.runoff_tied':
            return 'The runoff tied. Compare total stars.';
        case 'tabulation_logs.star.runoff_score_tiebreak':
            return `${log.winner} had more stars, ${log.winner_stars}–${log.runner_up_stars}.`;
        case 'tabulation_logs.star.runoff_score_tie':
            return `Both had ${stars(Number(log.stars))}.`;
        case 'tabulation_logs.star.runoff_five_star_tiebreak':
            return `${log.winner} had more five-star ratings, ${log.winner_votes}–${log.runner_up_votes}.`;
        case 'tabulation_logs.star.runoff_five_star_tie':
            return `Both received ${log.votes} five-star ratings.`;
        case 'tabulation_logs.star.runoff_random':
            return `The Sandbox used candidate order to select ${log.winner}.`;
        default:
            return '';
    }
}

// This is an optional teaching example, never a second tabulation. Compare
// only an unambiguous three-way tie for one remaining spot. Require both a
// clean sweep and a unique lead in preference votes across the tied field.
export function compareFinalists(results: starResults): string | null {
    const round = results.roundResults[0];
    const sorted = [...results.summaryData.candidates].sort((a, b) => b.score - a.score);
    const [leader, second] = sorted;
    if (!results.summaryData.nTallyVotes || !round?.winners.length || !second || leader.score === second.score) return null;
    const tied = sorted.filter(c => c.score === second.score);
    if (tied.length !== 3 || !round.runner_up.length) return null;
    const total = (c: starCandidate) => tied.reduce((sum, other) =>
        sum + (other.id === c.id ? 0 : c.votesPreferredOver[other.id]), 0);
    const alternate = tied.find(c => tied.every(other => c.id === other.id ||
        (c.winsAgainst[other.id] && total(c) > total(other))));
    const actual = [round.winners[0], round.runner_up[0]].find(c => c.id !== leader.id);
    if (!alternate || !actual || alternate.id === actual.id) return null;
    const forLeader = leader.votesPreferredOver[alternate.id];
    const forAlternate = alternate.votesPreferredOver[leader.id];
    if (forLeader === forAlternate) return null;

    const explanation = `BetterVoting advanced ${actual.name}. If we compare the three tied choices head to head first, ` +
        `${alternate.name} beats both opponents and would face ${leader.name} instead.`;
    const sameWinner = (forLeader > forAlternate ? leader.id : alternate.id) === round.winners[0].id;
    if (sameWinner) return explanation + ' The winner stays the same.';
    return explanation + (forLeader > forAlternate
        ? ` In that example, ${leader.name} would beat ${alternate.name} ${forLeader}–${forAlternate}.`
        : ` In that example, ${alternate.name} would beat ${leader.name} ${forAlternate}–${forLeader}.`);
}

export function starReport(results: starResults, names: string[], rows: number[][]): string {
    const { candidates, nTallyVotes, nAbstentions } = results.summaryData;
    const round = results.roundResults[0];
    const lines = ['[Single-winner STAR Voting]', 'BetterVoting Sandbox · Practice', '',
        `${rows.length} practice ${rows.length === 1 ? 'ballot' : 'ballots'}`, names.join(', ')];
    // Keep repeated rows compact and preserve the input order.
    for (let i = 0; i < rows.length;) {
        let end = i + 1;
        while (end < rows.length && rows[i] === rows[end]) end++;
        lines.push((end > i + 1 ? `${end - i} × ` : '') + rows[i].join(', '));
        i = end;
    }
    if (nAbstentions) lines.push('', nAbstentions === 1
        ? 'BetterVoting excluded one ballot because it gave every choice the same score.'
        : `BetterVoting excluded ${nAbstentions} ballots because each gave every choice the same score.`);
    if (!nTallyVotes || !round?.winners.length) return [...lines, '', 'No ballots to tally.'].join('\n');

    const winner = round.winners[0];
    const other = round.runner_up[0];
    const width = Math.max(...names.map(name => name.length));
    const sorted = [...candidates].sort((a, b) => b.score - a.score);
    lines.push('', '[Scoring round]', 'Add the stars for each choice. The two highest scores advance.',
        ...sorted.map(c => `  ${c.name.padEnd(width)}  ${stars(c.score)}`));
    if (!other) return [...lines, '', '[Result]', `${winner.name} wins uncontested.`].join('\n');

    const steps = (runoff: boolean) => round.logs.filter(log => typeof log !== 'string' &&
        log.key.startsWith('tabulation_logs.star.runoff_') === runoff).map(describeStep).filter(Boolean);
    const scoringSteps = steps(false);
    if (scoringSteps.length) lines.push('', '[Choosing the finalists]', ...scoringSteps);
    const finalists = sorted.filter(c => c.id === winner.id || c.id === other.id);
    const votes = (c: starCandidate) => c.votesPreferredOver[c.id === winner.id ? other.id : winner.id];
    const preferences = votes(winner) + votes(other);
    const equal = nTallyVotes - preferences;
    lines.push('', `${list.format(finalists.map(c => c.name))} advance.`, '',
        '[Automatic runoff]', 'Each ballot counts for the finalist it scored higher.',
        ...finalists.map(c => `  ${c.name.padEnd(width)}  ${votes(c)}`), `  Equal support  ${equal}`,
        '', '[Runoff math]', `${nTallyVotes} counted − ${equal} equal support = ${preferences} with a preference`);
    if (preferences) {
        lines.push(`Majority needed = ${Math.floor(preferences / 2) + 1}`, '',
            '[Share of ballots with a preference]',
            ...finalists.map(c => `  ${c.name.padEnd(width)}  ${votes(c)} of ${preferences} (${Number((100 * votes(c) / preferences).toFixed(2))}%)`));
    }
    const runoffSteps = steps(true);
    if (runoffSteps.length) lines.push('', '[Runoff tiebreak]', ...runoffSteps);
    lines.push('', '[Result]', `${winner.name} wins.`);
    return lines.join('\n');
}
