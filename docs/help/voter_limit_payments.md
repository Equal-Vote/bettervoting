---
layout: default
title: Voter Limits and Payments
description: Check the cost of finalizing an election, increase the voter limit during voting, and find out what to do if payment confirmation is delayed.
nav_order: 6
parent: Setting Up Your Election
grand_parent: Running an Election
---

<div class="voter-limit-guide" lang="en" markdown="1">

# Voter limits and payments

English · [Polski](voter_limit_payments_pl.md) · [Español](voter_limit_payments_es.md)

Your **voter limit** is the number of people you can put on an election’s voter list. The quote depends on the size of the list, even if fewer people cast a ballot.

* **Setting up a draft?** [Check the quote](#review-the-quote) before you finalize.
* **Already finalized?** [Add voters before or during voting](#adding-voters-after-finalization).
* **Payment submitted?** [Check the status or find your receipt](#check-payment).

{: .voter-limit-preview }
> **Feature preview.** These screens show a test version. We’ve hidden email addresses for voter privacy and left out sample amounts and limits because pricing may change. Use the quote for your election.

## Prepare your voter list

1. Open **Manage Voters** in the election editor. Choose **Yes** to restrict voting to a list.
2. For email invitations, select **BetterVoting-managed voter IDs**, then **Add Voters**.
3. Enter one email address per line and select **Submit**, or use **Select File** to upload a CSV spreadsheet with an `email` column. Review any duplicates and verify the list after the upload.

![Manage Voters with Yes and BetterVoting-managed voter IDs selected. Add Voters is below these options.](../images/payment-voters.png)

## Review the quote
{: #review-the-quote }

Open **Publish & Share** and look above **Finalize Election**. If you see **No cost to finalize**, you can confirm in BetterVoting without going to checkout.

If you see **Cost to Finalize Election**, check three things.

* **Voter count.** Does it match your list? If it looks wrong, go back to **Manage Voters**.
* **Increase Voter Limit.** Check how many more voters you can add. **Already paid** shows any increase you bought earlier.
* **Total.** This is the amount due now. Check that it matches the total at checkout before paying.

![The quote separates the increase in the voter limit from the total due. Example figures are hidden.](../images/payment-quote.png)

## Finalize and pay if needed

1. Check your ballot, settings and start time. [Finalizing](election_states.md#finalized) locks the setup and clears test ballots. **Without a start time, voting opens immediately.**
2. Select **Finalize Election**. Choose **Cancel** if you need to make changes.
3. If payment is required, select **Proceed to Payment**. Review the total on Stripe, the checkout service, and select **Pay** once. Canceling checkout leaves your limit unchanged.

![The confirmation dialog offers Cancel and Proceed to Payment. The amount is hidden.](../images/payment-confirm.png)

## Confirm the election and invite voters

Wait for the message **Your election is finalized!** If **Confirming payment** stays on screen, [check the payment status](#check-payment) before taking further action.

![The confirmation shows Payment received and offers Not Now or Email My Voters.](../images/payment-finalized.png)

**You send the invitations separately.** Select **Email My Voters** to open **Manage Voters**, or **Not Now** to return later. Select **Draft Email Blast** and review the recipients and message before [sending invitations](emails_to_voters.md#sending-an-email-blast).

## Adding voters after finalization
{: #adding-voters-after-finalization }

**Finalized for free?** You can still add people to an existing voter list, both before a scheduled start and while voting is open. If a new member fills the last available spot, there’s no charge. Adding someone beyond that limit requires an increase, even if you’ve paid before.

Open **Manage Voters → Add Voters**. Keep the new entries handy and submit them.

{: .voter-limit-flow }
* **Will the full list fit within your current limit?**
* **Yes, at or below the limit** Finish adding the voters. No checkout is needed.
* **No, over the limit** Review the combined count and total. Pay for the increase, then return to **Add Voters** and **resubmit the new entries**.
* **Verify the list** Search for the new voters before sending invitations.

**Why submit again?** Checkout raises the limit but doesn’t save the pending entries. You only need to add the new voters. You don’t need to finalize again.

![Use the Search field under Email to verify the added voters. All addresses are hidden.](../images/payment-list.png)

To invite just one new voter, open their entry and choose **Draft Email**. Check the audience before sending a group message.

**Can’t find Add Voters?** Check that you’re an election owner or administrator and that the election uses a voter list. An unrestricted election can’t switch to a list after finalization.

## Check your payment and receipt
{: #check-payment }

**Where is my receipt?** Look for **BetterVoting Payment Receipt** in your email. Check the election, limit increase and total paid. Select **View Stripe receipt** for the payment record.

**What if confirmation is delayed or I left checkout?** If you already selected **Pay**, avoid paying again while you check. Reopen the election from **My Elections & Polls**. If you were finalizing, check **Publish & Share**. If you were adding voters, check **Manage Voters**.

**I have a receipt but nothing changed.** Contact the team using the email link at the bottom of [BetterVoting](https://bettervoting.com/). Describe the screen and when you paid. Keep voter lists, card details and private receipt links out of your message.

</div>
