---
layout: default
title: Issue Lifecycle
nav_order: 4
parent: Contribution Guide
has_children: true
---

# Issue Lifecycle

Work on BetterVoting is tracked on the [BetterVoting project board](https://github.com/orgs/Equal-Vote/projects/5). It covers three repos: [bettervoting](https://github.com/Equal-Vote/bettervoting), [terraform](https://github.com/Equal-Vote/terraform) and [argocd](https://github.com/Equal-Vote/argocd).

The board only shows work that's active or ready to start. Plenty of open issues aren't on it, and that's fine.

## Finding something to work on

1. Pick a card from the **To Do** column. Everything there is approved, and anyone can take it.
1. Assign yourself to the issue.
1. Move the card to **In Progress**.

If you'd like to work independently, or hand an issue to an AI agent, start with the board's **Well-Defined** view. You can finish those issues using only what's written in them, though some are still big or complex.

## Board columns

| Column | What it means |
| :-- | :-- |
| **Inbox** | New, and waiting for the project manager to look at it. Please don't start on these yet. |
| **To Do** | Approved and ready for anyone to pick up. |
| **In Progress** | Approved, and someone is working on it. |
| **In Review** | A pull request is open and ready for review. |
| **Done** | Finished. Cards are archived after about two weeks. |

Each piece of work gets one card: the issue if there is one, otherwise the pull request.

Some moves are automatic:

 * New issues in the bettervoting repo go to **Inbox**, and so do new pull requests that don't close an issue. Both need approval, so if you're planning something big, check before you build it.
 * Closing an issue, or merging or closing a pull request, moves its card to **Done**.
 * Moving an issue to **Done** closes it.

## Reporting a problem or idea

If you're using BetterVoting, the "Feedback?" button in the bottom right of the site is the quickest way to reach us.

Team members can [create an issue](https://github.com/Equal-Vote/bettervoting/issues/new/choose) directly. A good issue lets someone new to the project start without asking for more context:

 * Explain the problem and why it matters
 * List what needs to happen, and how we'll know it's done
 * Keep it as small as it can reasonably be

## Issue labels

 * **Role**: the kind of work, such as Front End, Back End, Dev Ops, UX Design or Writing
 * **Complexity**: Small, Medium or Large
 * **Well-Defined**: someone, or their agent, could finish the issue using only what's written in it. Any size of issue can be Well-Defined.

## Approval

Arend is the project manager, and reviews the Inbox. An approved issue moves to **To Do**. An approved pull request moves to **In Progress** if it's a draft, or **In Review** if it's ready. Anything else is taken off the board, or closed. An issue that's taken off the board can stay open.

If an issue is waiting on another issue, set the "blocked by" relationship on it.

## Pull requests

When your pull request is ready for review, move its card to **In Review**, unless it's still in the **Inbox**. See the [pull request guide](https://docs.bettervoting.com/contributions/developers/2_how_to_open_a_pull_request.html) for how to open one.

The assignee is whoever is doing the work, so a pull request stays assigned to its author. To ask someone for a review, request them as a reviewer instead of assigning them. The card shows both.

Everyone is welcome to review pull requests.

## Need help?

Leave the card in **In Progress**, describe where you're stuck in a comment on the issue, and share the link in the [#bettervoting Slack channel](https://starvoting.slack.com/archives/C01EBAT283H).

If you can't finish something, that's OK. Leave a comment about what you've done so far, unassign yourself, and move the card back to **To Do** so someone else can pick it up.
