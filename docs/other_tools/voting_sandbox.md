---
layout: default
title: Voting Sandbox
parent: Other Tools
nav_order: 4
description: Try practice ballots, read a STAR Voting count and see how a tie changes the finalists.
---

# Voting Sandbox

[Open the Voting Sandbox](https://bettervoting.com/sandbox) to try a count without signing in or creating an election. Edit a score and watch the results change.

Use made-up names and practice ballots. The Sandbox sends your entries to BetterVoting to calculate results. It has no **Save election** option. Reloading the page resets your edits.

## Try a one-minute demo

1. Open [Four snack ballots](https://bettervoting.com/sandbox?example=snacks). Keep **STAR** and **1** winner. Each voter scores Popcorn, Pretzels and Chips from 0 to 5 stars.
2. Look at **Charts**. Popcorn earns 14 stars and Pretzels earns 10. These two finalists advance to the automatic runoff, where each ballot counts for the finalist it scored higher. Popcorn wins 4–0.
3. Add `0,5,0` on a new line in **Votes**. Pretzels now leads the scoring round with 15 stars. Who wins the runoff?
4. Scroll down to **Race Details**. The tables are open by default. The four original ballots still prefer Popcorn. Only the new one prefers Pretzels, so Popcorn wins 4–1.

## Enter your own practice ballots

Separate names in **Candidates** with commas. In **Votes**, give one score per candidate in the same order, one ballot per line. You can give several choices the same score. A number followed by a colon repeats the whole ballot.

For example, with candidates `A,B,C,D,E`, these three lines represent 21 ballots.

```text
10:2,1,3,4,5
10:5,4,3,1,2
3,2,5,4,1
```

A earns 73 stars and E earns 71. A wins the runoff 11–10. A ballot that rates both finalists equally gives neither one a runoff vote.

If you see **Previous results**, the display still represents the last successful count. Finish the row or correct the highlighted input. If a request failed, select **Get Results** to retry. Wait for **Results up to date** before using the numbers.

## Read or download the count

The Sandbox opens in **Charts**. Select **Race Details** to hide or show its tables. Expand **Stats for Nerds** for additional details where available. For single-winner STAR, choose **Text report** to follow the scoring round, any tiebreaks and the runoff.

### Read the Full report

Select **Full report** for the details behind the count. If you added the fifth snack ballot, look for these numbers.

- In the **Runoff (Preference) Matrix**, an asterisk marks each finalist. Read across the Popcorn row to the Pretzels column. `4 - 0 - 1` means four ballots prefer Popcorn, none score them equally and one prefers Pretzels. The opposite cell reads `1 - 0 - 4`. With only two candidates the runoff already shows this comparison, so the matrix is omitted.
- In the ballot list, **Count ×** tells you how many times an identical ballot appears. Each ballot still counts separately.
- In **Score Distribution**, read across the row for Pretzels. One voter gave each score from five down to one. Nobody gave zero. That makes 15 stars in total, or 3.0 stars per counted ballot. A zero is a score. The Sandbox requires a score for every choice.
- **Range of Scores** looks at each ballot separately. The new ballot uses the whole scale from zero to five, so its range is five.
- Follow the **Scoring Round** and **Automatic Runoff Round** to see who advanced and how the winner was chosen.

### What counts as equal support?

Try three choices with the ballots below.

~~~text
2:5,3,0
2,4,0
4,4,0
3,3,3
~~~

BetterVoting treats the last ballot as an abstention because every choice has the same score. Four ballots count. The fourth ballot gives both finalists four stars and the third choice zero. It adds four stars to each finalist and gives neither a runoff vote. That is **equal support**.

The runoff is 2–1. The winner has 2 of 4 counted ballots (50%) and 2 of 3 ballots with a preference (66.67%). The majority is based on those three. If no one prefers either finalist, the report explains the tie without dividing by zero.

## Compare methods

Try **Full report** after adding the fifth snack ballot. Under Score Voting, the most stars decide the winner. Pretzels would win with 15 stars. Under STAR, Popcorn wins the runoff 4–1. A change of method can change the winner even when every score stays the same.

The Plurality example assumes each counted ballot gives one vote to its highest-rated choice. If any ballot has a tie at the top, the report skips this comparison. A Condorcet winner beats every other choice head to head. There might be none. **Divergence from STAR** appears only when a different candidate wins a comparison. **Unresolved comparisons** lists ties and cases where the scores cannot identify a single favorite. These examples leave the STAR result unchanged.

**Download .txt** saves your selected text report. It includes the candidate names and practice ballots. Check the file before sharing it. The download becomes available again when the current inputs have been counted.

## Try a tie for second

Open [A three-way tie for second](https://bettervoting.com/sandbox?example=ladder) and choose **Text report**. A earns 7 stars. B, C and D each earn 6. Only B received a five-star rating, so B advances and A wins 2–1.

Choose **Compare tiebreaks** to explore a different order of steps. Comparing the three tied candidates head to head first would advance C, who would beat A 2–1. This teaching example stays separate from the BetterVoting result and the download.

Now change the first score on the second ballot from 2 to 4, or [open the edited example](https://bettervoting.com/sandbox?example=same). The second finalist still differs, but A wins either way.

If all other tiebreaks fail, the Sandbox uses candidate order so you can repeat the demonstration. See [how BetterVoting resolves ties in elections]({{ '/help/ties.html' | relative_url }}#star-voting). The **STAR Voting Lab** link opens a separate exercise without sending your entries to the Lab.
