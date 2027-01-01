# BetterVoting

BetterVoting is an online election and polling platform built by the Equal Vote Coalition, supporting multiple voting methods (STAR, IRV, Approval, Ranked Robin, and others).

## Language

**Support Actions**:
The canonical trio of ways a visitor can support the project — Volunteer, Donate, Merch — surfaced together in both the nav's "Support Us" dropdown and the landing page's support stripe. `/volunteer` redirects to the codebase contribution guide, so Volunteer already covers code/docs contribution — it isn't a separate action.
_Avoid_: Contribute (same destination as Volunteer, not a distinct Support Action)

**Submission Channel**:
The route by which a ballot enters an election. Three are defined: **Online** (`submitted_via_browser`), a voter casts it on the website; **Admin upload** (`submitted_via_admin`), an election admin uploads it; **Integration** (`submitted_via_integration`), an external service such as a discord bot sends it, signed with the key matching the election's `auth_key`. Only an election with an `auth_key` can allow the integration channel; a vote counts as an integration ballot when it arrives with a token signed by that key and the election lists the channel. An election lists the channels it accepts in `allowed_submit_types` on `ElectionSettings`; when unset it accepts online and admin upload. Like the other settings, the list can only be changed while the election is a draft.
_Distinct from_ `ballot_source`, which says whether an election's ballots come from live voting or from a prior election's archive.

**Voter Roll**:
The list of voters an election admin has registered for an election. Each entry is identified by a voter ID, an email, or both. The admin UI calls it the "voter list" and the code calls its entries "election roll" rows; they are the same thing.
_Avoid_: Electorate, voter database

**Roll Conflict**:
An entry being added to a Voter Roll that matches an existing entry, or another entry in the same upload, by voter ID or by email. Emails match regardless of letter case. Conflicting entries are never added twice and never overwrite the existing entry; the admin is told about them and confirms before the rest are added.
_Avoid_: Duplicate (too loose about which entry wins), collision

**Voter Group**:
A named subset of a Voter Roll. Each voter entry belongs to at most one Voter Group. A race can be limited to one or more Voter Groups, and a voter only sees the races open to their group. A race that isn't limited is open to every voter; a race limited to an empty set of groups is open to no one, which the admin is warned about. An election's list of Voter Groups is fixed once the election is finalized. The code calls this a "precinct".
_Avoid_: Precinct (implies geography, which polls and organisations don't have), cluster, cohort

**Entitlement**:
A paid-for (or granted) increase to something an election is allowed, such as its voter limit. An election's total for a kind of entitlement is its free-tier default plus every entitlement it has been given.
_Avoid_: Credit, upgrade

**Line Item**:
One line of a purchase: a kind of entitlement, a quantity, and the Unit Price and Unit Entitlement that each unit of that quantity carries. A line's totals are always its unit values times its quantity.
_Avoid_: Cart item, order line

**Unit Price**:
What one unit of a Line Item costs, in cents. On a Line Item, and anywhere a purchase meets Stripe, "amount" means money in cents and never a count of voters or other entitlement.
_Avoid_: Unit cents, price per block

**Unit Entitlement**:
How much entitlement one unit of a Line Item grants, such as the number of voters in a Voter Block.
_Avoid_: Entitlement amount (reads as money)

**Voter Block**:
The unit a voter-limit increase is bought in: a fixed number of voters at a fixed Unit Price. A purchase's quantity counts Voter Blocks, never voters.
_Avoid_: Additional voters (names the effect, not the unit), voter pack

**Account**:
A person's BetterVoting login, together with the organization it speaks for: the organization's name and logo, its sector, and whether we may say publicly that it trusts BetterVoting. Each Account stands for at most one organization. An organization that has only run elections elsewhere has no Account.
_Avoid_: Organization (as a separate record), customer, profile

**Follow-up**:
What was gathered about one election after it ended: consent to show basic facts about it, consent to include its anonymized ballots in the Dataset, interest in a case study, and private feedback. There is at most one Follow-up per election, whether it came from the email sent to the election's owner or was entered by staff. It exists from the moment that email is sent, even if nobody replies, or from when staff enter it if that comes first. The election may have been run somewhere other than BetterVoting.
_Avoid_: Feedback (only one part of a Follow-up), endorsement (reads as political), testimonial

**Dataset**:
The public collection of elections whose anonymized ballots anyone can download for research. It can include elections run somewhere other than BetterVoting. An election is in the Dataset only while its Follow-up consents to it and it had enough ballots; a BetterVoting election's results must also be public. Sharing only an election's basic information does not put it in the Dataset.
_Avoid_: Public archive (the older collection of replicated public elections), research export

**Quote**:
Something a person said about BetterVoting or a voting method that they agreed to have published, along with their name, title and photo if given. A Quote can belong to an Account, come from a Follow-up, both, or neither, as when staff find one elsewhere.
_Avoid_: Testimonial, review

**System Admin**:
A member of the Equal Vote team who looks after BetterVoting as a whole, rather than any one election. Being a System Admin gives no power over other people's elections, ballots or Voter Rolls. Only System Admins decide who becomes a System Admin or joins Outreach.
_Avoid_: Admin on its own (means someone running one election), superuser

**Outreach**:
The role for sales and marketing volunteers who gather, approve and publish Follow-ups. Like a System Admin, someone in Outreach belongs to no particular election and gets no power over any.
_Avoid_: Marketing, comms (teams that use the results, not the role)
