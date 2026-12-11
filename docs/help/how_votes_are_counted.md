---
layout: default
title: How Each Method Is Counted
nav_order: 2
parent: Counting and Results
grand_parent: Running an Election
---

{:toc}

# How Each Method Is Counted

This page says exactly how BetterVoting turns ballots into winners, for every voting method it offers, including every tie-breaker.

It has three parts:

1. [The basics](#the-basics): rules shared by every method.
2. [Each method](#each-method), in words.
3. [Pseudocode](#pseudocode) for each method, for anyone who wants to re-count a result themselves.

Our [source code](https://github.com/Equal-Vote/bettervoting/tree/main/packages/backend/src/Tabulators/) is the final authority. If this page and the code ever disagree, the code decides the result and this page has a bug: please [tell us](mailto:elections@equal.vote).

## The basics

### One race at a time

Each race is counted on its own. A ballot takes part in a race only if it contains that race. In an election with [voter groups](voter_groups.md), a voter who wasn't shown a race is not counted in it at all, not even as a blank.

The candidates in a race are the listed candidates plus any write-ins the election admin has approved.

### Blank means zero

A candidate the voter left blank is treated as a score of 0, as not approved, or as unranked, depending on the method. An unranked candidate is ranked below every candidate the voter did rank.

### Ballots that are set aside

Before counting a race, some ballots are set aside. The ballots that remain are the **tallied ballots**, and every count below uses only those.

A ballot is set aside for the first reason in this list that applies:

1. **Out of bounds.** A mark is outside the range the method allows.
2. **Abstention.** The ballot expresses no choice in this race, as defined in the table.
3. **Overvote** (Choose One only). More than one candidate is marked.

| Method | Allowed marks | Abstention |
|:---|:---|:---|
| STAR, Bloc STAR, Proportional STAR | 0 to 5 | Every candidate has the same score. This includes all blank, all 0, and also all 3 or all 5. |
| Approval | 0 or 1 | No candidate is approved |
| Choose One | 0 or 1 | No candidate is marked |
| Ranked Robin, Ranked Choice, STV | 0 (unranked) up to the election's rank limit | No candidate is ranked |

Two things follow that are easy to miss:

* In the STAR family a ballot giving every candidate 5 stars is an abstention. In Approval a ballot approving every candidate is **not**: it is tallied.
* Setting a ballot aside changes more than the totals. In Proportional STAR and STV the quota is computed from the number of tallied ballots.

### Head-to-head preferences

Several methods ask which of two candidates a ballot prefers.

* **Scores:** the ballot prefers the candidate it scored higher.
* **Ranks:** the ballot prefers the candidate it ranked better (1 is best). A ranked candidate is preferred to an unranked one.
* If the two have the same score or rank, or are both unranked, the ballot has no preference between them.

Candidate A **beats** candidate B head-to-head when more tallied ballots prefer A to B than prefer B to A.

### The random tie-break order

When a rule below says a tie is broken **randomly**, it means this: before a race is counted, its candidates are shuffled into one fixed order, the **tie-break order**. A random tie goes to whichever tied candidate comes first in that order.

* The shuffle is deterministic. Its seed is the number of ballots in the race (before any are set aside) plus a number derived from the race's ID. Re-counting the same ballots always gives the same order.
* The order changes whenever a ballot is added, so nobody can know it before voting ends.
* One order is used for the whole race. If the same group of candidates is tied twice in one count, the same candidate wins both times.

The exact shuffle is in [shuffleCandidatesForRandomTiebreak.ts](https://github.com/Equal-Vote/bettervoting/blob/main/packages/backend/src/Tabulators/shuffleCandidatesForRandomTiebreak.ts). The results page states when a random tie-breaker was used. (The [sandbox](https://bettervoting.com/sandbox) has no shuffle: its tie-break order is the order you type the candidates in.)

### Exact arithmetic

Proportional STAR, Ranked Choice and STV use exact fractions, not rounded decimals, with one exception stated under [STV](#single-transferable-vote-stv).

### More than one winner

Each method below says how it fills several seats. The pseudocode assumes a race has at least as many candidates as seats.

## Each method

### STAR Voting

Voters score each candidate from 0 to 5.

Each candidate has three numbers, all computed from the tallied ballots:

* **Total score:** the sum of the scores they received.
* **Five-star count:** how many ballots gave them 5.
* **Head-to-head preferences** against every other candidate.

**Scoring round.** The two candidates with the highest total scores are the finalists.

* If two candidates tie for the highest score and the third is lower, both advance. No tie-breaker is needed.
* A tie-breaker is needed only when the second-highest and third-highest scores are equal. Call the candidates on that score the tied group. (If the top score is strictly higher, that candidate is already a finalist and the tied group competes for one place. Otherwise the tied group includes the top candidate and competes for both places.)
    1. **Head-to-head.** If the tied group is exactly two candidates and one beats the other head-to-head, that one advances.
    2. **Five-star count.** Otherwise, the tied candidate with strictly the most five-star ratings advances. If a place is still open, this repeats among the rest of the tied group.
    3. **Random.** If places are still open, the candidates tied for the most five-star ratings among those left are taken in tie-break order.

**Automatic runoff.** Each tallied ballot counts as one vote for the finalist it prefers, or for neither if it scored them equally. The finalist who beats the other head-to-head wins. If the runoff is tied:

1. **Score.** The finalist with the higher total score wins.
2. **Five-star count.** If the scores are equal, the finalist with more five-star ratings wins.
3. **Random.** Otherwise the finalist who comes first in the tie-break order wins.

### Bloc STAR Voting

Bloc STAR is STAR Voting for more than one seat, when the election uses the Basic (not Proportional) multi-winner option.

The first seat is filled exactly as in single-winner STAR. That winner is removed, and the whole STAR count (scoring round, then runoff) is run again among the remaining candidates for the next seat, until every seat is filled.

Nothing about the ballots changes between seats. Total scores, five-star counts and head-to-head preferences are computed once, from all tallied ballots, and reused. If only one candidate remains, they take the seat.

### Proportional STAR Voting

Proportional STAR (STAR-PR) is the method known technically as [Allocated Score](https://electowiki.org/wiki/Allocated_Score). There is no runoff.

**Quota.** The quota is the number of tallied ballots divided by the number of seats. It is usually a fraction.

**Weights.** Every tallied ballot starts with a weight of 1. A ballot's **weighted score** for a candidate is its score for that candidate times its current weight.

Seats are filled one per round:

1. **Elect.** Add up each remaining candidate's weighted scores. The candidate with the highest total is elected. A tie is broken randomly.
2. **Find the winner's strongest supporters.** Sort the ballots by their weighted score for the winner, highest first. Go down the list adding up ballot weights until the running total reaches the quota. The weighted score of the ballot where that happens is the **cut-off**.
3. **Use up a quota of weight.**
    * Every ballot whose weighted score for the winner is above the cut-off has its weight set to 0.
    * The ballots exactly on the cut-off share the rest of the quota equally: each has its weight multiplied by the same factor, chosen so that the total weight used up this round is exactly one quota.
4. Repeat with the new weights until every seat is filled.

Details that matter:

* The sort in step 2 is on **weighted** score, so a 5-star ballot at weight ½ ranks level with a ballot that gave 2.5 stars' worth.
* If the winner's supporters hold less than a quota of weight, the cut-off is 0. The shortfall is then taken equally from every ballot that gave the winner no weighted score, including ballots that scored the winner 0.
* With one seat, Proportional STAR simply elects the candidate with the highest total score. That is not the same as single-winner STAR, which has a runoff.

**Example.** Six voters, two seats, so the quota is 3.

| Voter | X | Y | Z |
|:---|:---|:---|:---|
| 1 | 5 | 0 | 3 |
| 2 | 5 | 4 | 1 |
| 3 | 4 | 4 | 1 |
| 4 | 3 | 0 | 3 |
| 5 | 2 | 4 | 4 |
| 6 | 1 | 4 | 3 |

* Round 1: X has 20 stars, Y 16, Z 15. X is elected.
* Sorted by score for X, the weights reach the quota of 3 at voter 3, who gave X 4 stars. The cut-off is 4. Voters 1 and 2 are above it and drop to weight 0. Voter 3 is the only ballot on the cut-off and supplies the remaining 1, also dropping to 0.
* Round 2 counts voters 4, 5 and 6 at full weight: Y has 8 stars, Z has 10. Z is elected.

### Approval Voting

Voters approve as many candidates as they like. Each candidate's total is the number of tallied ballots that approve them.

The candidate with the most approvals wins. A tie is broken randomly.

With more than one seat, the seats go to the candidates with the most approvals, in order. A tie for any seat is broken randomly. Ballots are not reweighted between seats.

### Choose One

Voters mark one candidate. A ballot marking more than one is set aside as an overvote.

The candidate with the most votes wins. A tie is broken randomly. With more than one seat, the seats go to the candidates with the most votes, in order, with ties broken randomly.

### Ranked Robin

Voters rank candidates. Equal rankings are allowed and mean no preference between those candidates.

Every pair of candidates is compared head-to-head, once, using all tallied ballots. For each matchup a candidate gets:

* 1 win if they beat the other candidate,
* ½ if the matchup is tied,
* 0 if they lose.

The candidate with the most wins is elected. If candidates are tied for the most wins:

1. **Head-to-head.** If exactly two candidates are tied and one beats the other head-to-head, that one wins.
2. **Random.** Otherwise (more than two tied, or the two also tied each other) the tie is broken randomly.

With more than one seat, the winner is removed and the remaining candidate with the most wins takes the next seat, with the same tie-breakers. Win totals are **not** recounted after a candidate is removed: every seat uses the totals from the full set of matchups.

### Ranked Choice Voting (RCV / IRV)

Voters rank candidates. Counting happens in rounds.

In each round every ballot still in play counts for the remaining candidate it ranks best.

1. Count each remaining candidate's ballots.
2. The **majority** for the round is more than half of the ballots counting for a remaining candidate in that round: half that number, plus one, rounded down. It shrinks as ballots run out of candidates.
3. If the leading candidate has at least the majority, they are elected.
4. Otherwise the candidate with the fewest votes is eliminated. Each of their ballots moves to the remaining candidate it ranks next.

**Ties**, whether for the lead or for elimination, are decided the same way: compare the tied candidates' totals in the previous round, then the round before that, back to the first round. Whoever was ahead at the first difference is treated as ahead now. If they were level in every round, the tie is broken randomly: the candidate later in the tie-break order is the one eliminated.

**Ballots that stop counting.** A ballot is dropped from later rounds (it is *exhausted*) when:

* none of the remaining candidates is ranked on it, or
* the ballot was recorded with an **overvote rank** (a rank given to more than one candidate) and its best remaining candidate is at or beyond that rank.

Overvote ranks are recorded for uploaded ballots. The on-screen ballot warns about equal rankings but does not record an overvote rank. If a ballot with an equal ranking and no overvote rank is counted, it counts whole for one of the equally ranked candidates: the one standing lowest in the count at that moment (before the first round, the one latest in the tie-break order).

**More than one seat (Basic).** After a winner is elected, the count starts over from the beginning with that winner removed: every eliminated candidate returns, and every ballot counts at full value for its best-ranked candidate who has not been elected. This repeats until the seats are filled. When ties look back at previous rounds, they look back across the whole count, including rounds for earlier seats.

### Single Transferable Vote (STV)

STV is the proportional form of Ranked Choice Voting. In the usual vocabulary, BetterVoting's STV uses a fixed Droop quota and fractional surplus transfers applied to all of a winner's ballots.

**Quota.** Tallied ballots divided by (seats + 1), rounded down, plus 1. It is set once and never changes.

**Weights.** Every tallied ballot starts with a weight of 1. A candidate's total is the sum of the weights of the ballots currently counting for them.

Each round does exactly one of these, checked in this order:

1. **Elect.** If the leading candidate's total is at least the quota, they are elected. Their surplus is transferred: every ballot counting for them has its weight multiplied by (total − quota) ÷ total, and the result is rounded **down** to five decimal places. Each of those ballots then moves to the remaining candidate it ranks next.
2. **Fill the remaining seats.** Otherwise, if the number of remaining candidates is no more than the number of unfilled seats, all of them are elected and the count ends.
3. **Eliminate.** Otherwise the candidate with the lowest total is eliminated, and their ballots move on at their current weights.

Only one candidate is elected per round. If two candidates are over the quota at once, the one with the lower total is elected in the next round.

Ties and exhausted ballots work exactly as in [Ranked Choice Voting](#ranked-choice-voting-rcv--irv). Elected and eliminated candidates receive no further ballots.

With one seat, STV is not the same as Ranked Choice Voting: STV's quota is fixed at the start, while Ranked Choice's majority shrinks as ballots are exhausted.

## Pseudocode

The pseudocode is written as plain Python so that it can be run. It is a description of the count, not the code BetterVoting runs.

Every function takes:

* `ballots`: the ballots that contain this race,
* `candidates`: the race's candidates,
* `seats`: how many winners to elect,
* `order`: the candidates in [tie-break order](#the-random-tie-break-order), first place first.

Each returns the winners in the order they were elected.

### Shared pieces

```python
from fractions import Fraction
from math import floor, inf


class Ballot:
    def __init__(self, marks, overvote_rank=None):
        self.marks = marks                    # {candidate: score, approval or rank}
        self.overvote_rank = overvote_rank    # ranked ballots only; usually None
        self.weight = Fraction(1)


def mark(ballot, c):
    """A blank counts as 0."""
    return ballot.marks.get(c) or 0


def tallied(ballots, candidates, lowest, highest,
            same_marks_abstain=False, one_choice_only=False):
    """Set aside out-of-bounds ballots, abstentions and overvotes, in that order."""
    kept = []
    for b in ballots:
        marks = [mark(b, c) for c in candidates]
        if any(m < lowest or m > highest for m in marks):
            continue                                    # out of bounds
        blank = marks[0] if same_marks_abstain else 0
        if all(m == blank for m in marks):
            continue                                    # abstention
        if one_choice_only and sum(marks) > 1:
            continue                                    # overvote
        kept.append(b)
    return kept


def prefers_by_score(b, a, c):
    return mark(b, a) > mark(b, c)


def prefers_by_rank(b, a, c):
    return (mark(b, a) or inf) < (mark(b, c) or inf)    # unranked is last


def head_to_head(kept, candidates, prefers):
    """Returns beats(a, c): True when more ballots prefer a to c than c to a."""
    over = {a: {c: sum(1 for b in kept if prefers(b, a, c)) for c in candidates}
            for a in candidates}
    return lambda a, c: over[a][c] > over[c][a]
```

### STAR and Bloc STAR

```python
def star(ballots, candidates, seats, order):
    kept = tallied(ballots, candidates, 0, 5, same_marks_abstain=True)
    score = {c: sum(mark(b, c) for b in kept) for c in candidates}
    fives = {c: sum(1 for b in kept if mark(b, c) == 5) for c in candidates}
    beats = head_to_head(kept, candidates, prefers_by_score)

    def finalists(remaining):
        ranked = sorted(remaining, key=lambda c: (-score[c], order.index(c)))
        if len(ranked) <= 2 or score[ranked[1]] != score[ranked[2]]:
            return ranked[:2]                           # no tie for second place
        chosen = [ranked[0]] if score[ranked[0]] > score[ranked[1]] else []
        tied = [c for c in ranked if score[c] == score[ranked[1]]]
        # 1. head-to-head, only when exactly two are tied
        if len(tied) == 2 and beats(tied[0], tied[1]) != beats(tied[1], tied[0]):
            return [ranked[0], tied[0] if beats(tied[0], tied[1]) else tied[1]]
        # 2. strictly most five-star ratings
        tied.sort(key=lambda c: (-fives[c], order.index(c)))
        while len(chosen) < 2 and fives[tied[0]] > fives[tied[1]]:
            chosen.append(tied.pop(0))
        # 3. random, among those tied for the most five-star ratings
        if len(chosen) < 2:
            tied = [c for c in tied if fives[c] == fives[tied[0]]]
            tied.sort(key=order.index)
            while len(chosen) < 2:
                chosen.append(tied.pop(0))
        return chosen

    def runoff(a, b):
        if beats(a, b) != beats(b, a):
            return a if beats(a, b) else b
        if score[a] != score[b]:
            return a if score[a] > score[b] else b
        if fives[a] != fives[b]:
            return a if fives[a] > fives[b] else b
        return min(a, b, key=order.index)

    winners, remaining = [], list(candidates)
    for _ in range(seats):
        winner = remaining[0] if len(remaining) == 1 else runoff(*finalists(remaining))
        winners.append(winner)
        remaining.remove(winner)
    return winners
```

### Proportional STAR

```python
def proportional_star(ballots, candidates, seats, order):
    kept = tallied(ballots, candidates, 0, 5, same_marks_abstain=True)
    quota = Fraction(len(kept), seats)
    winners, remaining = [], list(candidates)

    while len(winners) < seats and remaining:
        # 1. elect the highest weighted total; ties go to tie-break order
        total = {c: sum(b.weight * mark(b, c) for b in kept) for c in remaining}
        winner = min(remaining, key=lambda c: (-total[c], order.index(c)))
        winners.append(winner)
        remaining.remove(winner)

        # 2. find the cut-off among the winner's supporters
        support = {b: b.weight * mark(b, winner) for b in kept}
        running, cutoff = Fraction(0), None
        for b in sorted(kept, key=lambda b: -support[b]):
            running += b.weight
            cutoff = support[b]
            if running >= quota:
                break
        if cutoff is None:                               # no ballots at all
            continue

        # 3. use up exactly one quota of weight
        above = sum(b.weight for b in kept if support[b] > cutoff)
        on_cutoff = sum(b.weight for b in kept if support[b] == cutoff)
        for b in kept:
            if support[b] > cutoff:
                b.weight = Fraction(0)
            elif support[b] == cutoff and on_cutoff > 0:
                b.weight *= 1 - (quota - above) / on_cutoff
    return winners
```

### Approval and Choose One

```python
def approval(ballots, candidates, seats, order):
    kept = tallied(ballots, candidates, 0, 1)
    total = {c: sum(mark(b, c) for b in kept) for c in candidates}
    return sorted(candidates, key=lambda c: (-total[c], order.index(c)))[:seats]


def choose_one(ballots, candidates, seats, order):
    kept = tallied(ballots, candidates, 0, 1, one_choice_only=True)
    total = {c: sum(mark(b, c) for b in kept) for c in candidates}
    return sorted(candidates, key=lambda c: (-total[c], order.index(c)))[:seats]
```

### Ranked Robin

```python
def ranked_robin(ballots, candidates, seats, order, rank_limit=inf):
    kept = tallied(ballots, candidates, 0, rank_limit)
    beats = head_to_head(kept, candidates, prefers_by_rank)
    wins = {c: sum(1 if beats(c, o) else 0 if beats(o, c) else 0.5
                   for o in candidates if o != c)
            for c in candidates}

    winners = []
    remaining = sorted(candidates, key=lambda c: (-wins[c], order.index(c)))
    for _ in range(seats):
        top = [c for c in remaining if wins[c] == wins[remaining[0]]]
        if len(top) == 2 and beats(top[0], top[1]) != beats(top[1], top[0]):
            winner = top[0] if beats(top[0], top[1]) else top[1]    # head-to-head
        else:
            winner = top[0]                             # clear lead, or random
        winners.append(winner)
        remaining.remove(winner)
    return winners
```

### Ranked Choice Voting and STV

```python
def ranked_choice(ballots, candidates, seats, order, rank_limit=inf):
    return _rounds(ballots, candidates, seats, order, rank_limit, proportional=False)


def stv(ballots, candidates, seats, order, rank_limit=inf):
    return _rounds(ballots, candidates, seats, order, rank_limit, proportional=True)


def _rounds(ballots, candidates, seats, order, rank_limit, proportional):
    kept = tallied(ballots, candidates, 0, rank_limit)
    in_order = sorted(candidates, key=order.index)
    pile = {c: [] for c in candidates}                   # ballots counting for c
    history = {c: [] for c in candidates}                # c's total in each round

    def place(moving, remaining):
        """Give each ballot to its best-ranked remaining candidate, or drop it."""
        if not remaining:
            return                                       # nobody left: all exhausted
        for b in moving:
            best = remaining[0]
            for c in remaining:                          # on equal ranks, the later one
                if not (mark(b, best) or inf) < (mark(b, c) or inf):
                    best = c
            rank = mark(b, best)
            if b.overvote_rank and rank > b.overvote_rank:
                rank = b.overvote_rank
            overvoted = b.overvote_rank and rank == b.overvote_rank
            if rank != 0 and not overvoted:
                pile[best].append(b)                     # otherwise exhausted

    winners, remaining = [], list(in_order)
    place(kept, remaining)
    quota = floor(len(kept) / (seats + 1)) + 1           # used by STV only

    while len(winners) < seats and remaining:
        for c in candidates:
            history[c].append(sum(b.weight for b in pile[c]))
        # leader first; ties by earlier rounds (latest first), then tie-break order
        remaining.sort(key=lambda c: ([-t for t in reversed(history[c])], order.index(c)))
        leader = remaining[0]
        most = history[leader][-1]
        if not proportional:
            in_play = sum(history[c][-1] for c in remaining)
            quota = floor(in_play / 2) + 1               # majority of ballots in play

        if most >= quota:
            winners.append(leader)
            if proportional:
                remaining.remove(leader)
                keep = (most - quota) / most             # surplus fraction
                moving, pile[leader] = pile[leader], []
                for b in moving:
                    b.weight = Fraction(floor(b.weight * keep * 100000), 100000)
                place(moving, remaining)
            else:                                        # start over without the winners
                remaining = [c for c in in_order if c not in winners]
                pile = {c: [] for c in candidates}
                place(kept, remaining)
        elif proportional and len(remaining) <= seats - len(winners):
            winners.extend(remaining)
            break
        else:
            loser = remaining.pop()                      # last place
            moving, pile[loser] = pile[loser], []
            place(moving, remaining)
    return winners
```

The code also has a setting that exhausts a ranked ballot after a run of skipped ranks. No screen sets it, so it is off for every election and is left out above.

## Possible future changes

Everything above describes how votes are counted today. The changes below are under discussion and are **not** in effect. If one is adopted, this page must change with it, and results of elections counted before and after may differ.

### Stop a ranked ballot at an equal ranking

**Today.** In Ranked Choice Voting and STV, a ballot cast on screen that gives two candidates the same rank is counted whole for one of them: the one standing lowest in the count at that moment. The ballot page warns that such a ballot may be void, but it is not.

**Proposed.** Count the ballot normally for every candidate ranked above the equal ranking. Once all of those candidates are out of the count, the ballot is exhausted, and it is never given to either of the equally ranked candidates. This is the rule already applied to uploaded ballots that carry an overvote rank.

**What would change.** Ballots that now move to a trailing candidate would instead leave the count, which can change who is eliminated and who wins. Ranked Robin is not affected: equal rankings are allowed there.

### Count a ballot with equal scores as a vote

**Today.** In the STAR family, a ballot giving every candidate the same score is an abstention, whether that score is 0, 3 or 5. In the other methods a ballot of all zeros or all blanks is an abstention.

**Proposed.** Only a ballot left completely blank is an abstention. A ballot of 3-3-3-3, 5-5-5-5 or 0-0-0-0 is tallied, and so is a ballot with a single 0 and the rest blank.

**What would change.**

* **Proportional STAR and STV.** More ballots count toward the quota, so the quota is larger. This can change who is elected.
* **Single-winner methods and Bloc STAR.** Winners do not change. Vote counts and percentages include the extra ballots.
* **Blank and zero.** A blank would still count as a score of 0 for each candidate, but a ballot of all zeros and a ballot of all blanks would no longer be treated alike: the first is tallied and the second is not.

### Break larger Ranked Robin ties by win margins

**Today.** When three or more candidates are tied for the most wins, the tie is broken randomly. Head-to-head is used only when exactly two are tied. With three candidates, any cycle (A beats B, B beats C, C beats A) is a three-way tie and so is decided randomly.

**Proposed.** Use the tie-breaker in the published Ranked Robin rules. Among the tied candidates, add up each one's margins against the others: votes preferring them minus votes preferring the opponent, summed over those matchups. The candidate with the greatest total wins. Random is used only if that is also tied.

**What would change.** Ties among three or more candidates would usually be decided by the ballots instead of by the random order. Two-way ties would be decided as they are now, since the head-to-head winner is the one with the positive margin.

This is tracked in [issue 1469](https://github.com/Equal-Vote/bettervoting/issues/1469).
