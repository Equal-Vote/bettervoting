---
layout: default
title: Public Election Without Voter Emails
nav_order: 1
parent: Setting Up Your Election
grand_parent: Running an Election
---

# Run a public election without voter emails

Already registered and signed in? Follow along to elect a **Book Club Host** in a public practice election. Anyone can find the open election and vote. You can share one link in a group chat and keep the count hidden until voting closes.

If only members should vote, use a [voter ID list](security_options.md#id-list) instead. You can give each member a private ID without collecting email addresses.

<video id="public-election" controls playsinline preload="none" aria-label="Run a public election without voter emails" style="width: 100%; aspect-ratio: 16 / 9;" poster="../images/public-election.webp">
  <source src="../videos/public-election.mp4" type="video/mp4">
  <track kind="captions" src="../videos/public-election.en.vtt" srclang="en" label="English" default>
  <a href="../videos/public-election.mp4">Download the video</a>
</video>

The video uses fictional candidates and five sample ballots. Choose a time to jump to that step.

## 1. Build the ballot

[0:08](../videos/public-election.mp4#t=8) · On the [BetterVoting home page](https://bettervoting.com/), select **Create Election**.

1. Choose **Election** and **Just one**. Here the only race is the contest for host.
2. Enter **Book Club Host** under **Elected Office Title**.
3. Choose **Select the voting method**, then **Single-Winner** and **STAR Voting**. Voters give each candidate a score from 0 to 5 stars.
4. Enter Alex, Blair and Casey on separate lines under **Candidates**. Select **Next**, then **Customize in Editor** to review the settings before voting opens.

## 2. Choose who can vote

[0:43](../videos/public-election.mp4#t=43) · In **Manage Voters**, choose **No** when asked about a predefined voter list. Leave **device** selected. A browser cookie helps discourage repeat votes. It cannot verify who a voter is or whether they belong to the club.

## 3. Make the election searchable and check the ballot

[1:03](../videos/public-election.mp4#t=63) · Open **Settings** while the election is still a draft.

| Setting | For this demo | What voters see |
| --- | --- | --- |
| **Make Election Publicly Searchable** | On | The election appears in [Open Online Elections](https://bettervoting.com/browse) while voting is open. |
| **Show Preliminary Results** | Off | The [running tally](preliminary_results.md) stays hidden. You can share the final count later. |

Leaving public search off keeps the election out of the listing. Anyone with the link can still vote when there is no voter list.

Choose **Preview Ballot**, then **Vote**. Check the title, names and star ratings. The order of names may vary.

## 4. Open voting and share the link

[1:26](../videos/public-election.mp4#t=86) · This example has no start or end time. Voting opens as soon as you finalize, and you close it manually. For scheduled voting, see [Election States](election_states.md).

{: .warning }
> Finalizing locks the ballot and public search setting and deletes all test votes. Anyone who voted in the draft must vote again.

1. Select **Publish & Share**, then **Finalize Election**. Read the confirmation, select **Submit**, then **Done**.
2. Check that **Open for votes** is on. Choose **Share Election** and **Copy Link**.
3. Open the copied link in a private browser window. Look for **Book Club Host** and the **Vote** button. Keep the admin address private.
4. Share the copied link with a deadline and time zone. For example, “Help choose our next book club host! Anyone can vote in this demo until Friday at 6 pm Eastern.”

## 5. Close voting and publish the results

[2:02](../videos/public-election.mp4#t=122) · Return to **Publish & Share** at the deadline. Turn off **Open for votes** and confirm with **Submit**.

In **Settings**, turn on **Make Results Public** when you are ready. The confirmation may still say “Publish Preliminary Results?” Check that voting is closed before you confirm.

Select **Live Results**. Voters can use the same election link and choose **View Results**. In the example, Alex leads with 19 stars to Blair’s 15. In the automatic runoff, three of the five voters scored Blair higher than Alex. **Blair wins 3–2.**

## Why is my election missing from the listing?

Check that voting is open, the election has no voter list and you turned on **Make Election Publicly Searchable** before finalizing. The listing excludes drafts, elections waiting to open and closed elections. After closing, share the election link so voters can find the published results.

<script>
  const walkthrough = document.getElementById('public-election');
  document.querySelectorAll('a[href*="videos/public-election.mp4#t="]').forEach(link => {
    link.setAttribute('aria-label', 'Play video from ' + link.textContent);
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      walkthrough.currentTime = Number(link.hash.slice(3));
      walkthrough.focus();
      walkthrough.scrollIntoView({block: 'center'});
      walkthrough.play().catch(() => { window.location.href = link.href; });
    });
  });
</script>
