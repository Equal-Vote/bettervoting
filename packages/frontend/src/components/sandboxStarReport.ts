import type { starCandidate, starResults, tabulatorLog } from '@equal-vote/star-vote-shared/domain_model/ITabulators';

const list = new Intl.ListFormat('en');
const stars = (n: number) => `${n} ${n === 1 ? 'star' : 'stars'}`;

const fiveStars = (count: number) => `${count} five-star ${count === 1 ? 'rating' : 'ratings'}`;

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
            return `${names} each received ${fiveStars(Number(log.votes))}.`;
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
            return `Both received ${fiveStars(Number(log.votes))}.`;
        case 'tabulation_logs.star.runoff_random':
            return `The Sandbox used candidate order to select ${log.winner}.`;
        default:
            return '';
    }
}

// This is an optional teaching example, never a second tabulation. Compare
// only an unambiguous three-way tie for one remaining spot. Require both a
// clean sweep and a unique lead in preference votes across the tied field.
export function compareFinalists(results: starResults, changesOnly = false): string | null {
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
    if (sameWinner) return changesOnly ? null : explanation + ' The winner stays the same.';
    return explanation + (forLeader > forAlternate
        ? ` In that example, ${leader.name} would beat ${alternate.name} ${forLeader}–${forAlternate}.`
        : ` In that example, ${alternate.name} would beat ${leader.name} ${forAlternate}–${forLeader}.`);
}

// Text wraps on small screens. A group of fixed-width rows scrolls together.
type ReportLine = string | string[];

// Keep numbers in the same columns in the preview and the plain-text download.
function table(headers: string[], rows: (string | number)[][], separator = '  '): string[] {
    const cells = [headers, ...rows].map(row => row.map(String));
    const widths = headers.map((_, i) => cells.reduce((n, row) => Math.max(n, row[i].length), 0));
    return cells.map(row => row.map((cell, i) =>
        i === 0 ? cell.padEnd(widths[i]) : cell.padStart(widths[i])).join(separator));
}

function ballotGrid(names: string[], rows: number[][]): string[] {
    const groups = new Map<string, number>();
    for (const row of rows) {
        const key = row.join(',');
        groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    const repeated = groups.size < rows.length;
    const format = (cells: string[]) => cells.map((cell, i) => cell.padStart(names[i].length)).join(', ');
    const width = Math.max(5, String(rows.length).length);
    const lines = [(repeated ? 'Count'.padStart(width) + ' × ' : '') + format(names)];
    for (const [key, count] of groups) {
        lines.push((repeated ? String(count).padStart(width) + ' × ' : '') + format(key.split(',')));
    }
    return lines;
}

function preferenceMatrix(field: starCandidate[], finalists: starCandidate[], counted: number): ReportLine[] {
    const label = (c: starCandidate) => finalists.some(f => c.id === f.id) ? '* ' + c.name : c.name;
    const [header, ...rows] = table(['', ...field.map(label)], field.map(c => [
        label(c) + ' >', ...field.map(d => {
            if (c.id === d.id) return '---';
            const left = c.votesPreferredOver[d.id];
            const right = d.votesPreferredOver[c.id];
            return `${left} - ${counted - left - right} - ${right}`;
        }),
    ]), ' | ');
    return ['--- Runoff (Preference) Matrix ---', 'For - Equal Support - Against',
        'Read across each row. * marks a finalist.', '', [header, '-'.repeat(header.length), ...rows]];
}

// Use the same counted rows as STAR. Never assign a single favorite to a
// ballot that gave its highest score to more than one candidate.
function fullBreakdown(results: starResults, names: string[], rows: number[][]) {
    const { candidates, nTallyVotes } = results.summaryData;
    const { winners: [winner], runner_up: [other] } = results.roundResults[0];
    const a = names.indexOf(winner.name);
    const b = names.indexOf(other.name);
    const ratings = names.map(() => Array<number>(6).fill(0));
    const equal = Array<number>(6).fill(0);
    const ranges = Array<number>(6).fill(0);
    const favorites = names.map(() => 0);
    let sharedTop = 0;
    for (const row of rows) {
        if (row.every(score => score === row[0])) continue;
        row.forEach((score, i) => ratings[i][score]++);
        if (row[a] === row[b]) equal[row[a]]++;
        const top = Math.max(...row);
        ranges[top - Math.min(...row)]++;
        const first = row.indexOf(top);
        if (first === row.lastIndexOf(top)) favorites[first]++;
        else sharedTop++;
    }

    const changes: string[] = [];
    const unresolved: string[] = [];
    const highScore = Math.max(...candidates.map(c => c.score));
    const leaders = candidates.filter(c => c.score === highScore).map(c => c.name);
    if (leaders.length > 1) {
        unresolved.push(`Score Voting — ${list.format(leaders)} tie for first with ${stars(highScore)} each.`);
    } else if (leaders[0] !== winner.name) {
        changes.push(`Score Voting — ${leaders[0]} would win with ${stars(highScore)}. There is no runoff.`);
    }
    if (sharedTop) {
        unresolved.push(`Plurality — no projection. ${sharedTop} ${sharedTop === 1 ? 'ballot has' : 'ballots have'} a tie for highest score.`);
    } else {
        const top = Math.max(...favorites);
        const first = names.filter((_, i) => favorites[i] === top);
        if (first.length > 1 || first[0] !== winner.name) {
            const target = first.length > 1 ? unresolved : changes;
            target.push(first.length > 1 ? `Plurality — ${list.format(first)} tie for first.` : `Plurality — ${first[0]} would win.`,
                '  One vote per sole favorite. ' + names.map((name, i) => `${name} ${favorites[i]}`).join(' · '));
        }
    }

    const comparison: ReportLine[] = [];
    // With just two choices the matrix would repeat the runoff.
    const field = [...candidates].sort((c, d) => names.indexOf(c.name) - names.indexOf(d.name));
    if (field.length > 2) {
        comparison.push('', ...preferenceMatrix(field, [winner, other], nTallyVotes));
        const beats = (c: starCandidate, d: starCandidate) => c.votesPreferredOver[d.id] > d.votesPreferredOver[c.id];
        const best = field.find(c => field.every(d => c === d || beats(c, d)));
        const last = field.find(c => field.every(d => c === d || beats(d, c)));
        if (!best) comparison.push('', '[Condorcet Winner]', 'No choice beats every opponent head to head.');
        else if (best.id !== winner.id) changes.push(`Condorcet winner — ${best.name} beats every other choice head to head.`);
        if (last) comparison.push('', '[Condorcet Loser]', `${last.name} loses every head-to-head matchup.`);
    }
    if (changes.length) comparison.push('', '[Divergence from STAR]', ...changes);
    if (unresolved.length) comparison.push('', '[Unresolved comparisons]', ...unresolved);

    const bins = ['5', '4', '3', '2', '1', '0'];
    // The Sandbox requires a score for every choice. Zero is a rating, and
    // a whole-ballot abstention never enters the denominator for Avg.
    const [heading, ...counts] = table(['Candidate', ...bins, '|', 'Total', 'Avg'], field.map((c, i) => [
        c.name, ...ratings[i].reverse(), '|', c.score, (Math.round(c.score * 10 / nTallyVotes) / 10).toFixed(1),
    ]));
    const mid = (heading.indexOf('5') + heading.indexOf('0')) / 2;
    const scores = ['', '[Score Distribution] (how many ballots gave each star rating)',
        [' '.repeat(Math.floor(mid) - 2) + 'Score', heading, ...counts],
        `Avg = total stars divided by ${nTallyVotes} counted ${nTallyVotes === 1 ? 'ballot' : 'ballots'}.`,
        '', '[Range of Scores]', 'Highest score minus lowest on each counted ballot.',
        table(['Range', ...bins], [['Ballots', ...ranges.reverse()]])];

    const support = equal.reduce((sum, n) => sum + n, 0);
    const distribution = support ? ['', '[Equal support in the runoff]',
        `${support} of ${nTallyVotes} counted ${nTallyVotes === 1 ? 'ballot' : 'ballots'} gave ${winner.name} and ${other.name} the same score.`,
        table(['Stars', ...bins], [['Ballots', ...equal.reverse()]])] : [];
    return { comparison, scores, distribution };
}

export function starReport(results: starResults, names: string[], rows: number[][], full = false): ReportLine[] {
    const { candidates, nTallyVotes, nAbstentions } = results.summaryData;
    const round = results.roundResults[0];
    const detail = full && nTallyVotes && round?.winners.length && round.runner_up.length
        ? fullBreakdown(results, names, rows) : null;
    const lines: ReportLine[] = [full ? 'TABULATION RESULTS' : '[Single-winner STAR Voting]', 'BetterVoting Sandbox · Practice'];
    if (detail) lines.push(...detail.comparison);
    const entered = `${rows.length} practice ${rows.length === 1 ? 'ballot' : 'ballots'}`;
    if (full) {
        lines.push('', '--- STAR Voting Method (single winner) ---', '[STAR Voting]', `Tabulating ${entered}.`, '');
        lines.push(ballotGrid(names, rows));
    } else {
        lines.push('', entered, names.join(', '));
        for (let i = 0; i < rows.length;) {
            let end = i + 1;
            while (end < rows.length && rows[i] === rows[end]) end++;
            lines.push((end > i + 1 ? `${end - i} × ` : '') + rows[i].join(', '));
            i = end;
        }
    }
    if (nAbstentions) lines.push('', nAbstentions === 1
        ? 'BetterVoting excluded one ballot as an abstention because it gave every choice the same score.'
        : `BetterVoting excluded ${nAbstentions} ballots as abstentions because each gave every choice the same score.`);
    if (!nTallyVotes || !round?.winners.length) return [...lines, '', 'No ballots to tally.'];

    const winner = round.winners[0];
    const other = round.runner_up[0];
    const width = Math.max(...names.map(name => name.length));
    const sorted = [...candidates].sort((a, b) => b.score - a.score);
    if (detail) lines.push(...detail.scores);
    lines.push('', full ? '[STAR Voting: Scoring Round]' : '[Scoring round]',
        'Add the stars for each choice. The two highest scores advance.',
        ...sorted.map(c => `  ${c.name.padEnd(width)}  ${stars(c.score)}`));
    if (!other) return [...lines, '', '[Result]', `${winner.name} wins uncontested.`];

    const steps = (runoff: boolean) => round.logs.filter(log => typeof log !== 'string' &&
        log.key.startsWith('tabulation_logs.star.runoff_') === runoff).map(describeStep).filter(Boolean);
    const scoringSteps = steps(false);
    if (scoringSteps.length) lines.push('', '[Choosing the finalists]', ...scoringSteps);
    const finalists = sorted.filter(c => c.id === winner.id || c.id === other.id);
    const votes = (c: starCandidate) => c.votesPreferredOver[c.id === winner.id ? other.id : winner.id];
    const preferences = votes(winner) + votes(other);
    const equal = nTallyVotes - preferences;
    const labelWidth = Math.max(width, 'Equal Support'.length);
    lines.push('', `${list.format(finalists.map(c => c.name))} advance.`, '',
        full ? '[STAR Voting: Automatic Runoff Round]' : '[Automatic runoff]',
        'Each ballot counts for the finalist it scored higher.',
        ...finalists.map(c => `  ${c.name.padEnd(labelWidth)}  ${votes(c)}`), `  Equal Support  ${equal}`, '', '[Runoff math]');
    if (full) {
        const count = (n: number) => String(n).padStart(String(nTallyVotes).length);
        lines.push(`    ${count(nTallyVotes)}  counted ${nTallyVotes === 1 ? 'ballot' : 'ballots'}`,
            `  − ${count(equal)}  Equal Support`, '    ' + '─'.repeat(count(0).length),
            `    ${count(preferences)}  ${preferences === 1 ? 'voter' : 'voters'} with a preference`);
    } else {
        lines.push(`${nTallyVotes} counted − ${equal} equal support = ${preferences} with a preference`);
    }
    const share = (n: number, total: number) => `${Number((100 * n / total).toFixed(2))}%`;
    if (equal) lines.push('Equal support counts toward both finalists’ star totals and gives neither a runoff vote.');
    if (!preferences) lines.push('No ballot preferred either finalist. There is no percentage or majority to report.');
    if (preferences) lines.push(`Majority needed = ${Math.floor(preferences / 2) + 1}`);
    if (full && equal && preferences) {
        lines.push('', '[Runoff shares]', table(['Choice', 'Ballots', 'All counted', 'With preference'], [
            ...finalists.map(c => [c.name, votes(c), share(votes(c), nTallyVotes), share(votes(c), preferences)]),
            ['Equal support', equal, share(equal, nTallyVotes), '—'],
        ]));
    } else if (preferences) {
        lines.push('', '[Share of ballots with a preference]',
            ...finalists.map(c => `  ${c.name.padEnd(width)}  ${votes(c)} of ${preferences} (${share(votes(c), preferences)})`));
    }
    if (detail) lines.push(...detail.distribution);
    const runoffSteps = steps(true);
    if (runoffSteps.length) lines.push('', '[Runoff tiebreak]', ...runoffSteps);
    const byOrder = round.logs.some(log => typeof log !== 'string' && log.key === 'tabulation_logs.star.runoff_random');
    lines.push('', full ? '[STAR Voting: Winner]' : '[Result]', byOrder
        ? `${winner.name} wins by candidate order after a ${votes(winner)}–${votes(other)} runoff tie.`
        : `${winner.name} wins.`);
    return lines;
}
