# 14 — Governance actions: the On chain list and the page of one action

Design specification for [#361](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/361). **Design only:** this document does not implement or validate the application.

| | |
| --- | --- |
| Status | Draft for Darlington's review. The boards are drawn, rendered and checked as section 13 records; the 21 decisions of section 10.2, taken at their defaults, were approved by Darlington on 26 November 2026. Tally-only correction read back at revision 2397 on 29 November 2026, ready for documentation review; section 15 |
| Target | Branch from and merge into **`release/2.0.0`** |
| Code baseline | `release/2.0.0` at `813a22cf3926f27b802b933cb834515ca62a6b89`, read on 25 November 2026. Code links below are pinned to that commit. Nothing was run against a live application service or database. Tally amendment documentation rebased onto `8332de82e7f40b3cc714770b3204d0517604a4a6` on 29 November 2026; application code is unchanged |
| Dependencies | [01 — brief](01-redesign-brief.md), [03 — system and shell](03-design-system-and-shell.md), [04 — wallet, ownership and preferences](04-wallet-and-ownership.md) (section 15.10), [05 — discovery](05-drep-discovery.md) (table and cards), [07 — activity and governance](07-activity-and-governance.md) (governance reference card and tally, section 7; handoffs, section 8), [09 — budget proposals](09-budget-proposals.md) (groups, cycles, mandate action, figures that are not published) |
| Decisions | Darlington, 19 to 21 November 2026, as recorded in the ticket, and three on 25 November 2026 after the first boards (prototype entry points, a cycle labelled with a version number, who voted): section 10.1. The 21 decisions taken in this pass at their defaults are in section 10.2; he approved them on 26 November 2026 |
| Amended | 29 November 2026: section 5.4 follows spec 07's tally amendment for #439 (spec 07 section 18). The page 25 tally samples were subsequently corrected from revision 2387 and read back at **2397**; section 15 records the exact scope and limits. 10 December 2026: section 11.3 note 15 records that [#628](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/628) removed `GET /misc/proposal/:hash/metadata`; no design change. 27 December 2026: section 11 takes the amount distributed from the chain (#864), replacing spec 09 decision 34; no design change |
| Design source | Penpot `1694.io 2.0` (file `567e025f-9099-812e-8008-f346ae1e37b3`), new page **`25 Governance actions`** (id `1653a2bb-faea-579f-a6f7-60ba3a71f279`), written and read back at **revision 2092**: 229 boards in 55 families. On page `12 Prototype` the two placeholders for these pages were replaced by the designed pages and twelve boards were added (sections 9 and 13). No other page of the file was changed by that historical pass. Tally samples on page 25 and related prototype/language copies corrected at **revision 2397** on 29 November 2026; section 15 |

Paths are relative to the repository root. Requirements are proposed build behaviour unless explicitly identified as existing.

**Real and sample data on the boards.** Ten governance actions on the boards are real: the mandate and withdrawal actions of Intersect, Amaru, Cardano Builder DAO and AlphaGrowth from the research dataset of spec 09 (read on 19 November 2026), with their return addresses read from Koios `proposal_list` on 25 November 2026. Every other action is invented for the design, so that each type and each status can be shown: its board carries the line "Sample data: this action, its ID and its figures are invented for the design." under the source line. On the real actions four things are illustrations and not data: the abstract shown under "What it asks for", the group's own decision line under "Where it came from" (poll share and dates), the entity named under "Entity behind it", and the voters listed under "Who voted", whose names, IDs, votes and voting power are invented (those boards say so under the source line). The cycle label "v2.1" is invented too: no group labels a cycle with a version number today. Thresholds, as in spec 07, are samples.

## 1. Scope and boundaries

**In scope:** the On chain list at `/cardano-governance-actions`; the page of one governance action at `/cardano-governance-actions/<governance action id>`; who voted on it and how, on that page and in full at `/cardano-governance-actions/<governance action id>/votes`; the label of the 1694.io link to that page; the sentence under the Governance action view preference once the page is live; the data both pages need and where it comes from.

**Not in scope, and where it lives:**

| Subject | Owner |
| --- | --- |
| The Off chain list, the proposal page, the mini and expanded action cards, the Group filter and `?group=`, the four summary cards | [spec 09](09-budget-proposals.md), #245 |
| The Proposals menu in the header, the mobile menu and the four footer links | [spec 03](03-design-system-and-shell.md) section 4.2, #245 |
| The governance reference card and the tally rows themselves | [spec 07](07-activity-and-governance.md) section 7. This page reuses them; it does not draw a second tally |
| The preference's control, storage and link building | [spec 04](04-wallet-and-ownership.md) section 15.10; build tickets #323, #324, #325, #327. Not ticketed again from this design |
| MBOs and groups pages; Entities and the "link your wallet" claim; ADA Handles | #362, #364, #363. This page links to a group and to an entity profile and draws the stub of spec 09 section 10 |
| Voting, submitting an action, discussion | GovTool. This page hands off (section 6.3) |
| A voter's own page | A DRep's name links to the DRep profile (spec 06). Stake pools and committee members have no page on 1694.io and are not links |

## 2. Current implementation: facts and gaps

Read at the code baseline; the detail and line references are in section 11.

- There is no governance action list and no governance action page. `/proposals` and `/proposals/[proposalid]` show off-chain budget proposals. Governance actions appear only inside a DRep's Votes tab, the timeline and the voter Impact tab, each handing off to GovTool and AdaStat.
- The only governance-action API is `GET /proposals?query=` and `GET /proposals/:id`. The first requires a query, matches the ID, the transaction hash or the type (not the title), is not paged and stops at 20 rows. The second returns one action with its anchor and counts of votes by voter role: numbers of votes, not stake against a threshold.
- Status is not stored and not returned: the frontend derives it in `getLifecycleStatus()`. A filter or a count by status has to be computed on the server.
- The entity stores five epochs and one timestamp. There is no submission epoch and no calendar date for an epoch in the API.
- No withdrawal amount or recipient is stored as a field, and nothing links an action to an off-chain proposal, a group or a cycle.
- **Name clash, kept:** the API path `/proposals` means on-chain governance actions; the page path `/cardano-governance-proposals` means off-chain proposals. The new list endpoint should not make it worse (section 11.3, fact 3).

## 3. Routes and URL parameters

| Route | Page | Notes |
| --- | --- | --- |
| `/cardano-governance-actions` | On chain: the list | Decided 19 November 2026. Header: Proposals › On chain. Footer: "On-chain actions" |
| `/cardano-governance-actions/<governance action id>/votes` | Who voted on one governance action | Decided 25 November 2026 that the votes are shown; the route was approved 26 November 2026 (section 10.2, item 16). Breadcrumb: … / On chain / the title / Votes |
| `/cardano-governance-actions/<governance action id>` | One governance action | Decided 20 November 2026. `<governance action id>` is the CIP-129 ID (`gov_action1…`), which is the key of the `Proposal` entity. The form `<transaction hash>#<index>` and the bare transaction hash with index 0 resolve to the same page by redirect (proposed, section 10.2, item 2) |

List parameters, all optional, all carried in the address so that a list can be shared and the back button restores it:

| Parameter | Values | Default |
| --- | --- | --- |
| `q` | Free text: title, CIP-129 ID or transaction hash | none |
| `type` | `treasury-withdrawal`, `parameter-change`, `hard-fork`, `committee-update`, `new-constitution`, `no-confidence`, `info` | any |
| `status` | `voting`, `ratified`, `enacted`, `expired`, `dropped` | any |
| `sort` | `newest`, `oldest`, `ending`, `withdrawal` | `newest` |
| `page` | 1… | 1 |

The votes page takes its own parameters, on the same rules:

| Parameter | Values | Default |
| --- | --- | --- |
| `body` | `dreps`, `pools`, `committee` | the first voting body that votes on that type of action, in the order DReps, stake pools, Constitutional Committee |
| `vote` | `yes`, `no`, `abstain` | any |
| `q` | Free text: the voter's name or ID | none |
| `sort` | `power`, `newest`, `oldest` | `power` |
| `page` | 1… | 1 |

An unknown value is dropped, the list shows what the remaining parameters ask for, and a warning says which filter was dropped (`Actions: filter dropped from the address`), as spec 09 does for an unknown cycle. Changing the search, a filter or the sort returns to page 1. The preview site uses the same paths.

## 4. The On chain list

Board families `Actions…` (14). Breadcrumb: Home / Proposals (a level with no page of its own) / On chain.

### 4.1 Regions, in order

1. **Title and lead.** `h1` "Governance actions"; one sentence: "Every governance action submitted on Cardano: what it asks for, where it stands, how each voting body voted, and the budget proposals it carries."; the link "What is a governance action?", which opens the explainer of the seven types on Learn › CIP-1694.
2. **Source and freshness.** The source badge ("Source: Cardano mainnet", or the preview badge with the Preview label) and "Epoch 670 · updated 12 minutes ago". When stale: the "Data may be stale" badge, one sentence, the epoch line and "Check again" (section 4.4).
3. **Search.** One field: "Search by title, action ID or transaction hash". A query is shown in the field with a clear button.
4. **Filters.** Two select buttons, "Type: Any" and "Status: Any". Each opens a menu with Any first and the current choice checked. "Clear filters" appears when a filter or a query is set.
5. **Sort.** "Sort by" with a select button: Newest first (by submission), Oldest first, Voting ends soonest (open actions first, by expiry), Largest withdrawal (treasury withdrawals first, by amount). From 1024 px it sits on the search row, right-aligned; below, on its own row under the filters.
6. **Result count.** "104 governance actions", "41 governance actions match", "2 results for “amaru”".
7. **Results.** Table or cards (4.2).
8. **Pager.** Ten per page: Previous, numbered pages, Next, "Page 1 of 11 · 10 per page"; below 768 px, Previous, "Page 1 of 11", Next.

### 4.2 Table from 1024 px, cards below

Spec 05 draws the directory as a table from 768 px. This list has five columns and titles that run to two lines, so the table starts at **1024 px**; at 768 px the cards sit in two columns and at 375 px in one.

| Column (table) | Content | Notes |
| --- | --- | --- |
| Governance action | The title from the anchor, as written, in at most two lines (three on a card), as the link to the action's page; under it the short ID (first eight characters of the transaction hash, `…#index`) with a copy button that copies the whole ID | A title that cannot be read is "Title unavailable" in the secondary colour; the row still links |
| Type | A neutral badge: Treasury withdrawal, Parameter change, Hard fork, Committee update, New constitution, No confidence, Info action | The words of spec 07 section 7.1 |
| Status | A badge with a mark and a word: In voting, Ratified, Enacted, Expired, Dropped. Under it the one date that matters for that status: "Voting ends in epoch 673 · 15 December 2026", "Ratified in epoch 669 · …", "Enacted in epoch 661 · …", "Expired in epoch 656 · …", "Dropped in epoch 641 · …" | Never colour alone: the word carries the status |
| Group and cycle | The group's name; under it the cycle under the group's own label ("2025 Cardano Budget", "Round 1", "Cardano PRIME") and "· Mandate action" when the action is the group's mandate | An action with no known group shows a dash, with "no group linked" as its accessible text |
| Withdrawal | The amount for a treasury withdrawal, right-aligned in the figure face | A dash for every other type. The sum of the withdrawals when an action pays several addresses |

The whole row (the whole card) is the link target; the copy button is a separate target inside it. A card carries the same content in this order: type and status badges, title, short ID with copy, the date line, group · cycle, the withdrawal.

### 4.3 States

| State | Board family | What is shown |
| --- | --- | --- |
| Default | `Actions` | Ten rows covering every status and six of the seven types |
| Search results | `Actions: search results` | The query in the field, the count with the query, matching rows, no pager when one page |
| Filters applied | `Actions: filters applied` | "Type: Treasury withdrawal", "Status: Enacted", Clear filters, "41 governance actions match": real withdrawals of the four groups |
| Type menu, status menu, sort menu open | `Actions: type menu open`, `Actions: status menu open`, `Actions: sort open` | The menu under its button, Any or the default checked |
| First load | `Actions: first load` | "Loading governance actions…" and skeleton rows; the toolbar is usable |
| Loading the next page | `Actions: loading the next page` | The count line reads "Loading page 2…"; the rows of the page being left stay until the new ones arrive |
| No actions yet | `Actions: no actions yet` | Preview network: "No governance actions yet" and one sentence. No button |
| Nothing matches | `Actions: nothing matches` | "No governance actions match", one sentence, Clear filters |
| Could not load | `Actions: could not load` | "We could not load governance actions", one sentence, Try again. The source line is not shown |
| Stale data | `Actions: stale data` | The stale badge, the sentence, the epoch line, Check again; the list as last read |
| Filter dropped from the address | `Actions: filter dropped from the address` | A warning naming the value that was dropped; the list without that filter |
| ID copied | `Actions: ID copied` | "Governance action ID copied" beside the button, also announced to assistive technology |

### 4.4 When the list is called stale

The same rule as spec 09 section 6.5 and spec 05: the list is stale when the governance data was last read more than two epochs ago. The page never shows a status as current when it may not be: the badge and sentence stay until a fresh read succeeds.

## 5. The governance action page

Board families `Action…` (30). Breadcrumb: Home / Proposals / On chain / the title, cut with an ellipsis; below 768 px, On chain / Governance action.

### 5.1 Head

1. **Badges:** type, status, and "Mandate action" when the action is a group's mandate.
2. **Title** as written in the anchor, `h1`, never cut. If the anchor cannot be read: "Title unavailable" in the secondary colour (section 5.8).
3. **The governance action ID**, shortened in the middle, with a copy button that copies it whole. The full values are in the Identity card.
4. **"Submitted in epoch 570 · 18 July 2025".**
5. **Links.** "Copy link". With GovTool or AdaStat chosen as the governance action view, "Open on GovTool ↗" or "Open on AdaStat ↗" comes first, as a secondary button; with 1694.io chosen there is no link to another view (section 6.1).
6. **Source and freshness**, as on the list.

From 1024 px the page has a main column and a side column (360 px; 400 px from 1536 px) holding Identity and "Where this comes from". Below 1024 px there is one column: the main cards in the order below, then Identity, then the source card.

### 5.2 "Voting happens on GovTool" (an action in voting only)

The branded call to action of spec 09 section 8.3, first in the main column: GovTool's mark, "Voting happens on GovTool", "This action is open for voting. DReps cast their votes on GovTool; 1694.io shows the tally and does not take votes.", the button "Vote on GovTool ↗" and "Opens gov.tools in a new tab". It is shown for every value of the preference and on both networks (preview.gov.tools on the preview site). It is not shown once voting has closed.

### 5.3 Status

A list of steps, each with a mark, a name, and its epoch and date. A step that was reached has a filled mark with a tick; the current step has a ring; a step not reached is hollow and says "Not reached"; an ending that is not enactment has a cross. The marks differ by shape, and every step is also words.

| Status | Steps shown |
| --- | --- |
| In voting | Submitted · **Voting**: "Open until the end of epoch 673 · 15 December 2026", "4 epochs left" · Ratified: Not reached · Enacted: Not reached |
| Ratified | Submitted · Voting: "Closed in epoch 669 · …" · Ratified: epoch and date, "It reached every threshold. It takes effect at the next epoch boundary." · **Enacted**: "Expected at the start of epoch 670 · …" |
| Enacted | Submitted · Voting closed · Ratified · Enacted, each with its epoch and date |
| Expired | Submitted · Voting closed · Expired, with "It did not reach its thresholds before its deadline." An info action that ran its term reads "An info action cannot be ratified or enacted. It ran its full term and the vote stands as a signal." |
| Dropped | Submitted · Dropped, with "Another action of the same kind was enacted first, so this one could no longer take effect." |

### 5.4 Votes

The tally of spec 07 section 7.2, as amended on 29 November 2026 by #439 (spec 07 section 18): the label "Tally so far", "Final tally" or, when the tally state is unknown, "Tally"; one row per voting body that votes on that type of action, a sentence first and the bar with its threshold mark second; Yes and No on the same ledger denominator, eligible non-voters counting as No; the committee as seated counts with any abstention named; "Tally unavailable" with the threshold part and no bar when the figures are missing; thresholds to up to two decimals; no row for a body that does not vote on it; an info action's rows read "no threshold for info actions"; an action decided in the bootstrap phase reads "Not counted…" in the DRep row. Spec 07 section 7.2 is the source; where this summary and it differ, it wins.

Under it, added by this page:

- **Votes cast**, per voting body, as numbers: "198 Yes · 8 No · 1 Abstain"; for the committee "6 Yes · 0 No · 0 Abstain · 1 did not vote".
- One sentence naming who votes on this type: "DReps and the Constitutional committee vote on this type of action. Stake that did not vote counts as No." (the second sentence is left out for an info action and for a bootstrap-phase action). For a parameter change that touches a security-relevant parameter: "This parameter change touches a security-relevant parameter, so stake pools vote on it too."
- **No votes yet:** "No votes have been cast yet." above the rows. With a known denominator they read 0.0% Yes and 100.0% No (or seated zero Yes and every non-abstaining seat No). With no known denominator they read "Tally unavailable" with the threshold part and no bar or counts; a zero/zero percentage pair is not a real known tally.

### 5.4a Who voted

Added on 25 November 2026 (Darlington: "add who voted and how they voted"). A card under Votes, on every action that has at least one vote:

1. **The voting bodies that vote on this type of action**, each with the number of votes cast: "DReps (207)", "Constitutional committee (6)", and "Stake pools (563)" where pools vote. They are tabs from 768 px and one select button, "Voting body", below. A body that does not vote on the type has no tab; a bootstrap-phase action has no DReps tab.
2. **The five largest voters of the chosen body by voting power**, under "The five largest by voting power." For the Constitutional Committee every member is listed, under "Every member of the committee.", including a member who did not vote.
3. **Each row:** the voter's name; the short ID with a copy button that copies the whole ID; the vote as a badge with a mark and a word (Yes, No, Abstain, Did not vote); the voting power the vote carried, for DReps and pools; the epoch of the vote.
4. **"View all 213 votes"**, which opens the votes page (section 5.10) on the body that is chosen.

A DRep's name is a link to that DRep's profile. A DRep with no name reads "No name provided" and a pool with no name "Unnamed pool", both in the secondary colour and not links. A pool or a committee member is plain text: neither has a page on 1694.io.

**No votes yet:** the card reads "No votes have been cast yet." and "When a DRep, a stake pool or a committee member votes, the vote is listed here." There are no tabs and no link.

Boards: `Action` (DReps shown), `Action: who voted, the committee shown`, `Action: who voted, stake pools shown`, `Action: no votes yet`, and every other action board.

### 5.5 Treasury withdrawal (that type only)

Three facts side by side from 768 px, stacked below: **Awarded by this action**, **Distributed**, **Returned to treasury**. Then, where the record has it, the bar and legend of spec 09 (paid to vendors, scheduled, paused, cancelled, not in a matched contract) and the sentence saying the contract link was matched. Then **Paid to**: each withdrawal address in full, never cut, with a copy button, its amount, and "script address" where it is one.

| Case | Distributed | Returned to treasury | Board |
| --- | --- | --- | --- |
| A proposal of a group that reports per contract (Intersect) | The amount paid, with the bar | **Not attributable**, in words, with "Intersect returns unspent funds as a whole, not per proposal, so a return cannot be attributed to this action." | `Action` |
| The chain shows no return | The amount, or the stub | **₳ 0**, with "The chain shows no return to the treasury from this withdrawal." A true zero is shown only here | `Action: nothing returned to the treasury`, `Action: a mandate that is a lump sum…` |
| A figure the group has not published | The stub of spec 09 section 10: "Not published" and "Link the organisation’s wallet" (#364) | as the record says | `Action: a figure that is not published`, `Action: nothing returned to the treasury` |
| A contract that pays in a stablecoin | **Milestones completed: 3 of 12**, with "The contract pays in USDM, a stablecoin, so progress is shown as milestones completed." Each milestone’s amount is in the list below it (#871) | as the record says | `Action: paid in a stablecoin, milestones (sample figures)` |
| In voting or ratified | ₳ 0, "Nothing is withdrawn until the action is enacted."; the addresses are headed "To be paid to" | not shown | `Action: in voting`, `Action: no votes yet` |
| Expired or dropped | "Awarded by this action: ₳ 0", "This action was not enacted, so nothing was withdrawn."; the addresses are headed "Would have been paid to" | not shown | `Action: dropped` |

A figure that is not public is never drawn as zero.

### 5.6 Where it came from

| Case | Content |
| --- | --- |
| The action carries an off-chain proposal | The group's logo, its name as a link to the group, the cycle under the group's own label; "Carries the off-chain proposal" and the proposal's title as the link back to it; then, under a rule, **The group's own decision**: one line in the group's own mechanism ("DRep poll, off chain: 71.2% Yes · closed 2 June 2025"; a DAO vote; a committee decision) and "This is Intersect’s decision on the proposal, made off chain. It is separate from the on-chain vote on this action." |
| The action is a group's mandate (an info action) | The group and cycle, the "Mandate action" badge, "This action is Intersect’s mandate for 2025 Cardano Budget.", then **Proposals funded under it (39)**: the first four with their amounts, each a link, and "View all 39 proposals", which opens the Off chain list at `?group=…&cycle=…` |
| The mandate is a lump sum (a treasury withdrawal to the group) | "This action gave Cardano Builder DAO its funds for Round 1. Cardano Builder DAO awards them to applicants itself.", then the awards made under it and "View all 20 awards" |
| A lump sum whose awards are not published | "Planned use of the funds, as the action states it", the planned amounts, and "AlphaGrowth has not published the awards made from this withdrawal. When it does, they are listed here." |
| No known off-chain origin | "No off-chain proposal is linked to this action" and "1694.io links an action to a proposal from each group’s published record. No group’s record names this action." |

The cycle is always the group's own label: a year ("2025 Cardano Budget"), a round name ("Round 1") or a programme name ("Cardano PRIME"). Nothing parses it as a date. The on-chain vote (5.4) and the group's own decision are in different cards and are never merged into one figure.

### 5.7 What it asks for

"Abstract", the abstract from the anchor as published and in the language it was written in, "Shown as published, in the language it was written in.", and "Read the full text ↗", which opens the anchor file. The interface around it is translated; the text is not.

### 5.8 Identity, and when the anchor fails

The Identity card, each value in full, broken into equal lines and never cut, each with its own copy button: **Governance action ID** (transaction hash and index); **CIP-129 ID**; **Type**; **Anchor address**; **Anchor hash**, with one of three badges: "Hash matches the file", "Hash does not match", "File not reached"; **Deposit**, with "Returned when the action ended" or "Held until the action ends"; **Deposit return address**; **Entity behind it**, the entity's name as a link to its profile (#364) or "No entity has claimed this action."; and **View transaction ↗**, which follows the block explorer preference (spec 04 section 15.5) on both networks.

| Case | What changes | Board |
| --- | --- | --- |
| Anchor file not reached | The title is "Title unavailable"; "What it asks for" becomes "The text could not be loaded", one sentence, Try again and "Open the anchor file ↗"; the hash badge is "File not reached". Status, votes and identity stay | `Action: anchor file not reached` |
| Anchor hash does not match | A danger alert above the text: "The anchor file does not match its hash" and "The file now at the anchor address is not the one whose hash was recorded on chain. The text below may differ from what was voted on."; the hash badge is "Hash does not match". The text is still shown | `Action: anchor hash does not match` |

### 5.9 Page states

| State | Board family | What is shown |
| --- | --- | --- |
| Loading | `Action: loading` | "Loading the governance action…", skeleton title and cards |
| Could not load | `Action: could not load` | "We could not load this governance action", one sentence, Try again |
| Unknown ID | `Action: unknown ID` | "Governance action not found", one sentence, the ID as typed, and "All governance actions" |
| Stale data | `Action: stale data` | The stale badge, sentence, epoch line and Check again in the head; the page as last read |
| ID copied | `Action: ID copied` | "Governance action ID copied" beside the button |
| Preview network | `Action: on the preview testnet` | The preview source badge and label; every handoff goes to the preview hosts |

### 5.10 The votes page: who voted, and how

`/cardano-governance-actions/<governance action id>/votes`. Board families `Action votes…` (10). Breadcrumb: Home / Proposals / On chain / the action's title, cut with an ellipsis / Votes; below 768 px, Governance action / Votes.

**Regions, in order**

1. **Title.** `h1` "Who voted"; under it the label "Governance action" and the action's title as the link back to its page.
2. **Source and freshness**, as on the action's page.
3. **Voting body.** The same tabs as the card (a select button below 768 px), with the votes cast in each.
4. **Search**, "Search by name or ID", and the filter **"Vote: Any"** (Any, Yes, No, Abstain). "Clear filters" appears when either is set.
5. **Sort by:** Largest voting power first (default), Newest vote first, Oldest vote first. From 1024 px it sits on the search row, right-aligned.
6. **Count:** "277 DReps voted", "563 stake pools voted", "7 of 7 committee members voted", "270 votes match", "2 results for “lovelace”".
7. **The votes,** ten to a page: a table from 1024 px, cards below (two columns at 768 px).
8. **Pager**, as on the list.
9. **One sentence:** "DReps and stake pools that have not voted are not listed. Every committee member is listed, with “Did not vote” where that is so."

| Column | Content | Notes |
| --- | --- | --- |
| Voter (Member, for the committee) | The name, in one line (two on a card); under it the short ID with a copy button that copies the whole ID; "script" beside the ID of a script-based DRep | A DRep's name links to the DRep profile. Pools and committee members are not links |
| Vote | Yes, No or Abstain as a badge with a mark and the word; "Did not vote" for a committee member who has not voted. Under it, where the voter changed the vote: "Changed from No in epoch 643" | The vote shown is the one that counts: the last one cast. Never colour alone |
| Voting power | The stake the vote carried, right-aligned in the figure face | DReps and pools only. The committee has one vote a member, so its table has no such column |
| Voted | The epoch, and the date under it | |
| Rationale | "Read rationale" for a DRep, which opens that DRep's Votes tab at this action, where spec 07 draws the rationale; "Rationale ↗" for a pool or a committee member, which opens the vote's own anchor file in a new tab | A dash, with "no rationale" as its accessible text, where the vote has none |

| State | Board family | What is shown |
| --- | --- | --- |
| Default | `Action votes` | DReps, ten rows, largest voting power first |
| Another voting body | `Action votes: stake pools`, `Action votes: Constitutional Committee` | That body's votes; the committee without the voting power column |
| Vote menu open | `Action votes: vote menu open` | The menu under its button, Any checked |
| Filtered by vote | `Action votes: filtered by vote` | "Vote: Yes", Clear filters, "270 votes match" |
| Search results | `Action votes: search results` | The query in the field with a clear button, the count with the query, no pager when one page |
| Nothing matches | `Action votes: nothing matches` | "No votes match", one sentence, Clear filters |
| No votes yet | `Action votes: no votes yet` | "No votes have been cast yet" and one sentence. No tabs, no toolbar |
| Loading | `Action votes: loading` | "Loading votes…" and skeleton rows; the tabs and the toolbar are usable |
| Could not load | `Action votes: could not load` | "We could not load the votes", one sentence, Try again. The source line is not shown |

An unknown governance action ID shows the "Governance action not found" page of section 5.9. Stale data shows the stale badge and sentence of the action's page in the head; that state is not drawn for this page.

## 6. Links, handoffs and the Governance action view preference

### 6.1 The link set under each choice

Decided 19 and 20 November 2026 (spec 04 section 15.10; spec 07 section 8, rules 10 to 13). Drawn on one sheet, `Link rule and preference`, and on the page boards.

| Place | 1694.io chosen (default) | GovTool chosen | AdaStat chosen |
| --- | --- | --- | --- |
| Room for two links: the governance reference card, the mandate card, a proposal's header | View the action | View the action · Open on GovTool ↗ | View the action · Open on AdaStat ↗ |
| Room for one link: the compact card on the Timeline | View the action | View on GovTool ↗ | View on AdaStat ↗ |
| Room for one link: the on-chain line of a proposal card | On chain · Treasury withdrawal · Enacted → | … · GovTool ↗ | … · AdaStat ↗ |
| **The governance action page itself** | No link to another view | Open on GovTool ↗ | Open on AdaStat ↗ |
| Only GovTool can do it (voting) | Vote on GovTool ↗ | Vote on GovTool ↗ | Vote on GovTool ↗ |
| A row of the On chain list | The row opens the 1694.io page for every choice: the list is 1694.io's own view (section 10.2, item 4) | the same | the same |

The block explorer preference is separate and unaffected: "View transaction ↗" follows it whatever the governance action view is.

### 6.2 The label of the 1694.io link, and the sentence under the preference

Both were left to this ticket by spec 04 section 15.10 (rules 7 and 9) and spec 07 section 8.

- **The 1694.io link is labelled "View the action"**, the label spec 09 already draws on the mandate card. It opens in the same tab and carries no ↗. Its accessible name adds the title: "View the action: <title>". In a one-link place it reads "View the action" with the arrow of an internal link.
- **The sentence under the Governance action view preference, once the page is live**, replaces "Your choice is saved. Until the 1694.io action page is available, action links use GovTool and AdaStat.":

| Choice | Sentence |
| --- | --- |
| 1694.io | Action links open the action’s page on 1694.io. |
| GovTool | Action links show the 1694.io page first, then GovTool. Where there is room for one link, it opens GovTool. |
| AdaStat | Action links show the 1694.io page first, then AdaStat. Where there is room for one link, it opens AdaStat. |

The old line comes off, the default link switches to 1694.io and these sentences appear in the same change that makes the page available (the availability switch of #324, the line of #325, the links of #327 with the tally rows of #328, and "View the action" on the mandate card in #381).

### 6.3 External handoffs from the action page

| Link | Mainnet | Preview | Governed by |
| --- | --- | --- | --- |
| Vote on GovTool ↗ | `gov.tools/governance_actions/{hash}#{index}` | `preview.gov.tools/…` | Nothing: always GovTool (spec 07 section 8, rule 13) |
| Open on GovTool ↗ / Open on AdaStat ↗ | the same action on the chosen site | the preview host | Governance action view |
| View transaction ↗ | `cardanoscan.io/transaction/{hash}` by default | `preview.cardanoscan.io/…` | Block explorer preference |
| Read the full text ↗ / Open the anchor file ↗ | The anchor address; an `ipfs://` address through the site's configured gateway | the same | Nothing |

Rules 1 to 5 of spec 07 section 8 apply: an external link names its destination, ends with ↗, opens a new tab with `rel="noopener noreferrer"`, follows the site's network, and needs no confirmation. The AdaStat address form is still the open check of spec 09 section 16.3, item 32.

## 7. State and coverage matrix

Every family is drawn in English at 1280 and 375 px in light and at 1280 px in dark. The list families also have 375 px dark. `Actions`, `Actions: filters applied`, `Action`, `Action: in voting`, `Action: a group’s mandate, an info action` and `Action votes` are drawn at 375, 768, 1280 and 1536 px in both themes. `Actions` and `Action` are drawn in German, Swahili, Vietnamese, Japanese and Simplified Chinese at 1280 and 375 px in light, with one dark board each (Japanese, Chinese). The translations are unreviewed drafts.

| Ticket state | Where it is drawn |
| --- | --- |
| Loading | `Actions: first load`, `Actions: loading the next page`, `Action: loading` |
| No actions | `Actions: no actions yet` |
| Nothing matches | `Actions: nothing matches` |
| Could not load | `Actions: could not load`, `Action: could not load` |
| Stale data | `Actions: stale data`, `Action: stale data` |
| Anchor unreachable or hash mismatch | `Action: anchor file not reached`, `Action: anchor hash does not match` |
| An action with no votes yet | `Action: no votes yet` |
| A type where only some voting bodies vote | `Action` (DReps and committee), `Action: ratified, a committee update` and `Action: a motion of no confidence` (DReps and pools), `Action: a parameter change that stake pools vote on`, `Action: a hard fork` and `Action: an info action with no group` (all three), `Action: decided in the bootstrap phase` |
| Each of the seven types | Treasury withdrawal `Action`; info `Action: a group’s mandate…`, `Action: an info action with no group`; parameter change `Action: expired, a parameter change`, `Action: a parameter change that stake pools vote on`; hard fork; new constitution; committee update; no confidence |
| Each status | Voting `Action: in voting`; ratified `Action: ratified, a committee update`; enacted `Action`; expired `Action: expired, a parameter change`; dropped `Action: dropped` |
| An unknown ID | `Action: unknown ID` |
| An action with no off-chain link | Every sample action; named on `Action: an info action with no group` |
| A cycle whose label is a year, a round name, a version number | `Action` and `Action: a group’s mandate…` ("2025 Cardano Budget"); `Action: a mandate that is a lump sum, cycle named as a round` ("Round 1"); `Action: a figure that is not published` ("Cardano PRIME"); `Action: a cycle labelled with a version number (sample)` ("v2.1", sample data: the label is shown exactly as the group wrote it, on the card and in the group line) |
| Who voted, and how | The card on every action board; `Action: who voted, the committee shown`, `Action: who voted, stake pools shown`; the ten `Action votes…` families (section 5.10) |
| Treasury: awarded, distributed, a return of 0; "not attributable"; a stub with its call to action | Section 5.5 |
| The link set under each of the three choices | `Action` (1694.io), `Action: GovTool chosen…`, `Action: AdaStat chosen…`, and the sheet `Link rule and preference` |

**Not drawn, and why:** 768 and 1536 px for the state families other than the six named above; the votes page in a language other than English, and its stale state; languages other than English for any state other than the default; the Preferences dialog with the new sentence in place (the three sentences are on the sheet; the dialog boards are page 13's and are redrawn when the page goes live, #325).

## 8. Responsive behaviour, accessibility and localisation

- **Widths.** 375, 768, 1280 and 1536 px, with the margins of spec 03 (16, 32, 40, 48 px). The list is a table from 1024 px. The action page has two columns from 1024 px. Facts sit side by side from 768 px.
- **Long values.** A title is never cut on the action page and takes at most two lines in a table row and three on a card. IDs, hashes and addresses break into equal lines in the figure face and are never cut; the short forms in the head and the list always have a copy button for the whole value.
- **Status and marks.** Every status, vote, step and hash result is a word with a mark; shapes differ as well as colours (tick, ring, hollow, cross; the threshold is a line on the bar and a number in the sentence).
- **Keyboard and focus.** Order follows the reading order of sections 4.1 and 5. In a table row the title link comes first and the copy button second. A menu opens under its button, takes focus, closes on Escape and returns focus to the button. Copy feedback is announced politely.
- **Target size.** Controls are 40 px tall; the copy buttons are 32 px visible inside a 44 px target, as on the profile pages.
- **Headings.** `h1` the page title (on a page that could not load or was not found, the message is the `h1`); `h2` each card of the action page and the title of a list state panel. The tally label and the fact labels are not headings (spec 03 section 2.2.1).
- **Localisation.** Interface strings come from `frontend/messages/<locale>.json`. Titles, abstracts and the names of groups, cycles and proposals stay as published. Dates and figures follow the locale as on the other pages. The cycle label is never parsed.
- **Reduced motion.** Skeletons do not pulse when the reader asks for reduced motion; nothing else on these pages moves.

## 9. Prototype

Page 25 carries the links of these two pages, since Penpot's viewer follows links between boards of one page only: 735 links on the 1280 px light, 375 px light and 1280 px dark boards, and five flows.

| Flow | Starts at |
| --- | --- |
| On chain: find a governance action and open it | `Actions — 1280 — light` |
| A governance action in voting: the tally, and the way to vote on GovTool | `Action: in voting — 1280 — light` |
| A group’s mandate, and a proposal funded under it | `Action: a group’s mandate, an info action — 1280 — light` |
| On chain: recover when the list cannot load | `Actions: could not load — 1280 — light` |
| Who voted on a governance action, and how | `Action votes — 1280 — light` |

Wired: every row of the list to the board of that action; the type, status and sort menus and their options; search and clear; the pager's Next; copy; the breadcrumb back to the list; Try again and Check again; "Vote on GovTool ↗", "Open on GovTool ↗", "Open on AdaStat ↗", "View transaction ↗" and the anchor of the real actions as addresses that open in a new tab; "View all … votes" to the votes page, its tabs, the vote menu, search, clear and the way back to the action.

**The entry points, on page `12 Prototype`** (decided 25 November 2026). Penpot's viewer follows links between boards of one page only, so the journeys that start outside these pages are wired on page 12, where the Off chain list, the proposal page and the Proposals menu already are:

- The two placeholders, `Governance actions: on chain (to design)` and `Governance action (to design)`, are replaced by the designed pages, `Governance actions: on chain` and `Governance action` (the Midgard withdrawal). Each kept its placeholder's id and place, so every link that led to a placeholder now lands on the designed page: "On chain" in the Proposals menu and in the footer, and "View the action" on the proposal page and on the cards.
- Twelve boards were added after the last board of the page: one for each of the other nine actions of the list's first page, Intersect's mandate action, and the votes page (`Governance action: who voted`).
- On the list every row opens its action. On an action the breadcrumb returns to the list; on the Midgard action the proposal and the group lead to `Proposal` and `Proposals`; on the mandate action the first funded proposal and "View all 39 proposals" do the same; on the hard fork "View all … votes" opens the votes page.
- On the Intersect proposal board, `Proposal`, the mandate card's "View the action" now opens Intersect's mandate action; before, every "View the action" led to the one placeholder.

**On page `18 Budget proposals`** (decided 26 November 2026) the same was done. Its twelve placeholders, `Governance actions: on chain (to design)` and `Governance action (to design)` at 1280, 768 and 375 px in both themes, are replaced by the designed list and the designed page of the Midgard withdrawal at the same size and theme, named `Governance actions: on chain` and `Governance action`. Each kept its placeholder's id, so the 492 links that led to a placeholder now land on a designed page. The designed pages are taller than the rows the placeholders stood in, so the twelve boards stand in two new rows under the last board of the page; no other board moved. On these boards the footer and the Proposals menu lead on within the page, the action's breadcrumb returns to the list, and its proposal and group lead to the Intersect proposal and the Off chain list of that size.

**On page `19 Budget proposals: languages`** (26 November 2026), the twenty translated placeholders for the same two pages are replaced by designed boards: German, Swahili, Vietnamese, Japanese and Simplified Chinese, at 1280 and 375 px in light. They repeat the translated default list and Midgard action of page 25, retaining each placeholder's id and layer-order position. The taller boards stand below the live page's previous bottom, not over existing boards. Like the other language-review boards on page 19, they have no prototype interactions; the translations remain unreviewed drafts.

**Not wired:** on page 18 the rows of the list open nothing, because page 18 has a board for one action only and a row that opened another action's page would mislead. Every other "View the action" on page 12, the mandate cards of Amaru, Cardano Builder DAO and AlphaGrowth among them, opens the Midgard action's board, as those actions have no board there.

## 10. Decisions

### 10.1 Decided by Darlington (recorded in the ticket; nothing here reopens them)

| Date | Decision |
| --- | --- |
| 19 November 2026 | Proposals splits into Off chain and On chain. On chain is the governance action list at `/cardano-governance-actions` |
| 19 November 2026 | "Voting body" is the wording for DReps, stake pool operators and the Constitutional Committee |
| 19 November 2026 | The Governance action view preference: three choices, default 1694.io, separate from the block explorer; our link first, then the chosen one; a one-link place follows the selection; on the action page itself the 1694.io link is left out; things only GovTool can do are a branded, prominent call to action |
| 19 November 2026 | A donation of 0 is shown as 0; refined the same day: stablecoin milestones as milestones completed; a return on a single Intersect proposal reads "not attributable"; a true 0 only where the chain shows none; a figure that is not public is the stub with "link your wallet" |
| 19 November 2026 | The concept is Group, `?group=`; a cycle carries the group's own label and is never parsed as a date |
| 20 November 2026 | One action is at `/cardano-governance-actions/<governance action id>` |
| 21 November 2026 | The four groups are Intersect, Amaru, Cardano Builder DAO and AlphaGrowth; the line under the preference stays until this page is live |
| 25 November 2026 | The prototype's entry points are wired by replacing the two placeholders on page 12 with the designed pages (section 9) |
| 25 November 2026 | A cycle labelled with a version number is drawn (section 7) |
| 25 November 2026 | The page shows who voted and how they voted (sections 5.4a and 5.10) |

### 10.2 Decided in this pass at their defaults, approved by Darlington on 26 November 2026

| # | Decision taken | Why | If not |
| --- | --- | --- | --- |
| 1 | The page titles are "Governance actions" (list) and the action's own title (page); the breadcrumb says "On chain", the menu's word | The menu item names where you are; the title names what is listed | Title the list "On-chain actions", the footer's words |
| 2 | The ID in the address is the CIP-129 ID; `<hash>#<index>` and a bare hash redirect to it | It is the entity's key and what GovTool and wallets show | Use the hash and index in the address |
| 3 | The table starts at 1024 px, not 768 px as the directory's does | Five columns and two-line titles do not fit 704 px | Drop Group and cycle from the table at 768 px |
| 4 | A row of the On chain list always opens the 1694.io page, whatever the preference | The list is 1694.io's own view; a row that left the site would make the list unusable for a reader who chose GovTool | Treat a row as a one-link place |
| 5 | Ten actions per page | The notes list's size; rows are tall | Twenty, as the directory |
| 6 | Sort options: Newest first, Oldest first, Voting ends soonest, Largest withdrawal | The four questions a reader brings | Remove or add |
| 7 | No Group filter on the On chain list in this pass; the group is shown on each row | The ticket asks for type and status; #245 owns the Group filter | Add "Group: Any" with `?group=` as on the Off chain list |
| 8 | The 1694.io link is labelled "View the action" everywhere | Already drawn on the mandate card (spec 09) | Another label |
| 9 | The three sentences under the preference (section 6.2) | One sentence per choice, saying what the reader will see | Other wording |
| 10 | The action page shows the abstract from the anchor under "What it asks for", not the whole text | The page is a record of the action; the full text is one link away, on the anchor | Show motivation and rationale too, collapsed |
| 11 | "Votes cast" as numbers and one sentence naming the bodies that vote are added under the tally | The ticket's test asks that a reader sees why a body has no row | Leave the tally alone |
| 12 | Status is a vertical list of steps at every width | It holds long dates and translated words without a second layout | A horizontal stepper from 1024 px |
| 13 | "Deposit return address" and the deposit's state are in the Identity card | The ticket lists deposit and return address under what the entity stores | Leave them out |
| 14 | For a lump sum whose awards are not published, the card lists the planned use as the action states it | It is the only public statement of where the funds go | Show only the sentence |
| 15 | The boards' "now" is epoch 670 (25 November 2026), not the epoch 594 of the older sample boards | The real actions carry real epochs; the two must agree on one page | Re-date the samples |

| 16 | Who voted is a card on the action's page with the five largest voters of one voting body, and the full list on its own route, `/cardano-governance-actions/<governance action id>/votes` | The action's page stays a record that can be read in one pass; the full list needs search, a filter and pages | Put the whole list in the card, ten to a page |
| 17 | One voting body at a time, as tabs with the count of votes cast | A DRep's stake, a pool's stake and a committee seat are not comparable in one column | One list with a "Voting body" filter |
| 18 | DReps and pools that have not voted are not listed; every committee member is, with "Did not vote" | The committee is a short fixed list and its tally counts members; the others run to thousands | List no one who has not voted |
| 19 | The vote shown is the last one cast, with "Changed from No in epoch 643" where it replaced an earlier one | It is the one that counts; the change is part of the record | Show only the current vote |
| 20 | A DRep's name links to the DRep profile; a pool and a committee member are plain text; "Read rationale" opens the DRep's Votes tab at this action | 1694.io has a page for a DRep and none for the other two | Link pools to the block explorer that the reader chose |
| 21 | The votes page defaults to the largest voting power first, ten to a page | The votes that decide the tally come first; ten matches the list | Newest first; twenty |

### 10.3 Open

1. **The entity behind an action.** Nothing on chain names it; #364 decides how an entity claims an action. Until then the row reads "No entity has claimed this action."
2. **The group's own decision line.** Its wording per mechanism (poll, DAO vote, committee) belongs to spec 09 section 9; the lines here are samples of the three kinds.
3. **The names of committee members and of stake pools.** The index stores a voter's ID only; where the names come from is in section 11.2a.
4. **Governance-literate check**, as spec 07 section 7.2 asks: the denominators, the "did not vote counts as No" sentence for each type, the wording for a dropped action, and whether the voting power shown for a vote is the stake at the time of the vote or at the close of voting.
5. **Native-speaker review** of the five draft translations.
6. **Darlington approved the decisions of section 10.2 on 26 November 2026.** A review of the boards themselves at revision 2092 is not recorded.

## 11. Data contract

What each part of the two pages needs, whether the API returns it today, whether an existing build ticket already covers it, and what is new work. Code was read at `release/2.0.0`, commit `813a22cf`; paths are relative to the repository root and `Lnn` are line numbers at that commit. Build tickets were read on GitLab on 25 November 2026: #319 to #328, #359, #360, #369 to #372, #374, #378, #381, #384, and a keyword scan of #246 to #411. "Not found" means the code or the tickets were searched and it is not there. A statement about an outside API marked "from memory, verify" was not fetched; the one thing fetched for this pass is Koios `proposal_list`, which returned `return_address`, `deposit`, `proposed_epoch` and `expiration` for the 43 real actions of the research dataset on 25 November 2026. Nothing was run against a live service or database.

**In short.** The list is new work throughout: paging, filters, sorts, the total, a status computed on the server, title search and freshness are in no build ticket. The action page's identity is mostly returned today; the hash-match state and the proposer are not. Stake tallies and thresholds are #320's; abstain and not-voted stake are not named there. Withdrawals are not stored on the action; #372 asks for the treasury figures by budget proposal, not by action. The reverse lookups from an action to its proposals, group, cycle and mandate are in no ticket (#369 to #372 give the forward direction). The build tickets for this design are numbered after the budget-proposal phase and must not repeat #323 to #328, #359 or #360.

### 11.1 The list (`/cardano-governance-actions`)

| Data item | Shown where | Available today? (endpoint + field, path and line) | Covered by an existing build ticket? | New work needed (what, likely source) |
| --- | --- | --- | --- | --- |
| Paged list of governance actions | List: rows, pager | **No.** `GET /proposals` requires `query` (`proposals.schemas.ts` L5–L7), has no page or size, and stops at 20 rows (`proposals.service.ts` L21). | **None.** #361 itself says "There is no paged or filtered list". No build ticket asks for one. | New list endpoint over the `proposals` table with `page` and page size, returning `data`, `totalItems`, `currentPage`, `itemsPerPage`, `totalPages` as the other lists do. Source: existing index. |
| Total count | List: result count | **No** on the list. `GET /misc/metrics` returns a site-wide `COUNT(*) FROM proposals` (`miscellaneous.service.ts` L268), unfiltered. | None. | Return the filtered total with the list. Source: existing index. |
| Counts per status | List: status filter | **No.** Not found in any endpoint. | None. | Grouped count by derived status, in the list response or beside it. Needs the current epoch on the server (see status row). |
| Search by ID | List: search | **Partly.** `proposal.id ILIKE %query%` (`proposals.service.ts` L17). `id` is the CIP-129 id (`proposal.entity.ts` L23–L24). | None. | Carry into the new list endpoint. |
| Search by transaction hash | List: search | **Partly.** `proposal.txHash ILIKE %query%` (`proposals.service.ts` L18). | None. | Carry into the new list endpoint. |
| Search by title | List: search | **No.** Search covers id, tx hash and type only (`proposals.service.ts` L17–L19). The title sits in `proposal_metadata.json_metadata->'body'->>'title'`, which this query does not join. | None. | Join `proposal_metadata` and match the title. Consider a trigram index as the DRep name search has (`migrations/1780250000000-AddDrepNameTrigramSearch.ts`). |
| Filter by type | List: filter | **No** as a filter. `governanceType ILIKE %query%` is part of the free-text search (`proposals.service.ts` L19). Column `governance_type` is indexed (`proposal.entity.ts` L17, L32–L40). | None for this list. (#319 adds type and status filters to the DRep votes API only.) | `type` parameter on the list endpoint. Source: existing index. |
| Filter by status | List: filter | **No.** | None for this list. | `status` parameter. Status is not stored; it must be derived on the server from the epoch columns and the current epoch. |
| Sort newest / oldest | List: sort | **Partly.** Fixed `ORDER BY proposal.createdAt DESC` (`proposals.service.ts` L20). `createdAt` is the time the row was first written by the sync, not the submission time; `blockTime` is the submission transaction's block time (`proposals-sync.worker.ts` L112–L119, L142). | None. | Sort by `block_time` both ways. `block_time` is nullable, so decide where nulls go. |
| Sort expiring soonest | List: sort | **No.** `expiration_epoch` is stored (`proposal.entity.ts` L63–L64) but nothing sorts by it, and it has no index. | None. | Sort open actions by `expiration_epoch`. Source: existing index. |
| Sort largest withdrawal | List: sort | **No.** No amount column exists. | None. | Needs the withdrawal total stored as a column first (see withdrawal row). |
| Title from the anchor | List row; action page header | **On one action only.** `GET /proposals/:id` → `metadata.body` is the whole anchor JSON (`proposals.service.ts` L54–L60); title is `metadata.body.body.title`. Not in `GET /proposals?query=` (no join; `serializeProposal` L65–L83). | #327: "Metadata could not be read: 'Title unavailable'" covers the card's wording, not the API field. | Return `title` as a field on list rows and on the action. Source: `proposal_metadata.json_metadata`. |
| Type | List row; action page | **Yes.** `governanceType` on both endpoints (`proposals.service.ts` L70). Values: `hard_fork_initiation`, `new_committee`, `new_constitution`, `info_action`, `no_confidence`, `parameter_change`, `treasury_withdrawals` (`proposal.entity.ts` L33–L40). | #327 owns the labels ("the seven types and Type unknown"). | None for the data. |
| Status | List row; action page | **Not as a field.** The API returns the five epoch columns; the frontend derives status in `getLifecycleStatus()` (`frontend/src/lib/governanceThresholds.ts` L121–L142): enacted, else ratified, else expired, else dropped, else expired if the current epoch is past `expiration_epoch`, else active. | #327 names the labels: "Voting open until epoch N, Ratified, Enacted, Expired, Dropped, Status unknown". #320 adds `tallyState` open or final. Neither returns a status field. | Return `status` from the server so filters, counts and rows agree. Needs the current epoch on the server (Blockfrost `/epochs/latest`, already called by `GovernanceService.getCurrentEpoch()` `governance.service.ts` L994–L1019). |
| Ratified, enacted, expired, dropped epochs | List row; action page timeline | **Yes.** `ratifiedEpoch`, `enactedEpoch`, `droppedEpoch`, `expiredEpoch` on both endpoints (`proposals.service.ts` L74–L77; entity L51–L61). | #372 asks for "the epochs and dates of submission, ratification and enactment" on the budget proposal record, reusing this index. | None for the epochs. |
| Expiration epoch (open action) | List row; action page | **Yes.** `expirationEpoch` (`proposals.service.ts` L78; entity L63–L64). | #327 ("Voting open until epoch N"). | None. |
| Submitted epoch | List row; action page timeline | **No.** Not stored. `blockTime` is returned (`proposals.service.ts` L79) and nullable (entity L78–L79). | #372 asks for the epoch and date of submission; it does not say where the epoch comes from. | Store the submission epoch at sync (Blockfrost's transaction answer carries the block; from memory, verify), or derive it from `block_time`. |
| Calendar date of each lifecycle epoch | List row; action page timeline | **No.** Only `blockTime` (submission) is a date. Nothing turns an epoch into a date in the API. Private helpers exist: `getEpochStartTime()` / `getEpochEndTime()` (`backend/src/governance/governance.service.ts` L705–L722), with a fixed 5-day epoch and a mainnet anchor that can be overridden by `CARDANO_EPOCH_ANCHOR_MS` (L50, L58–L63). | #326 formats dates and says "The epoch is always shown beside it"; it does not supply the dates. #372 and #381 ask for "the epochs and dates" on the proposal record and mandate card. | Return a date with each epoch. Source: epoch boundary times (Blockfrost `/epochs/{n}`; `queue-backend/src/blockfrost/blockfrost.service.ts` L422 already has `getEpoch()`), stored at sync. The 5-day constant is wrong for Preview, so do not reuse the helper as it is. |
| Group and cycle label of an action | List row; action page "Where it came from" | **No.** Nothing links an action to a group or cycle; no group or cycle exists in the data. | **#369**: "Add a curated table of group, cycle, governance action ids and the cycle's mandate action"; per cycle "the group's own label, its position in the group's order". It exposes a groups API, not a lookup from an action. | Read side: given an action id, return its group, cycle label and cycle position. Source: the curated table of #369. |
| Withdrawal amount (treasury withdrawal) | List row; action page | **Not as a field.** `governanceDescription` is returned raw (`proposals.service.ts` L71), copied from Blockfrost's `governance_description` (`proposals-sync.worker.ts` L133–L134). Its inner shape is not typed (`any`, entity L42–L43) and nothing in the repo reads withdrawals out of it. | #372 asks for "each withdrawal address with its amount and whether it is a script address" on the budget proposal record. #361: the entity "stores no withdrawal amount or recipient". | Parse or fetch withdrawals at sync and store total and per-address rows. Source: `governance_description`, or Blockfrost's proposal withdrawals endpoint (from memory, verify; the repo does not call it). |
| Source name | List: source line | **No.** Not in any response. The source is Blockfrost (`proposals-sync.worker.ts` L81, L107). | None for governance actions. | A constant or config value returned with freshness. |
| Freshness: time and epoch of last sync | List and action page: source line | **No.** Not exposed. Per row there is `updatedAt` (`proposals.service.ts` L81), which changes only when a row's values change (`skipUpdateIfNoValuesChanged`, `proposals-sync.worker.ts` L146). Sync runs are recorded in `cardano_sync_run` (`scope`, `finished`, `epoch`, `started_at`; `migrations/1793611800000-CardanoRequestBudget.ts`), scope `proposals-sync:all` (`queue-backend/src/blockfrost/sync-run.ts` L123); there is no finished-at column and no endpoint reads the table. | #289 (DRep list), #321 (timeline) and #322 (voter impact) add `updatedAt`, `epoch`, `chainEpoch` to their own endpoints. **None for governance actions.** Spec 07 section 12 row 8 asks for "The time of the last successful update and its epoch". | Return `updatedAt`, `epoch`, `chainEpoch` on the list and the action in the shape of #289. Source: record the finish time of the proposals sync. |
| Stale flag | List and action page | **No.** `GET /actions-proposals/freshness` exists but measures the budget-proposals upstream (`actions-proposals.service.ts` L131–L177), not governance actions. | #289 gives the rule for the DRep list: stale when the last update is over 24 hours old or two or more epochs behind, client-applied. None for governance actions. | Apply the same rule to the governance-actions freshness values. The proposals sync runs every 6 hours (`queue-backend/src/scheduler/recurring-jobs.json`). |

### 11.2 The governance action page (`/cardano-governance-actions/<governance action id>`)

| Data item | Shown where | Available today? (endpoint + field, path and line) | Covered by an existing build ticket? | New work needed (what, likely source) |
| --- | --- | --- | --- | --- |
| Transaction hash and index | Identity | **Yes.** `GET /proposals/:id` → `txHash`, `certIndex` (`proposals.service.ts` L68–L69). `certIndex` is the action's index in the transaction. | #372 and #384 show "the governance action id as transaction hash and index" on the proposal page. | None. Consider naming the field `index` in a new response. |
| CIP-129 id | Identity | **Yes.** `id` (`proposals.service.ts` L67; entity L23–L24 "CIP-129 Governance Action Identifier"), taken from Blockfrost's `id` (`proposals-sync.worker.ts` L129). | #372, #384: "the CIP-129 id". | None. The route looks an action up by this id only (`proposals.service.ts` L32); a `txhash#index` address would need its own lookup. |
| Type | Identity | **Yes.** `governanceType`. | #327. | None. |
| Anchor URL and anchor hash | Identity | **Yes.** `metadata.url`, `metadata.hash` (`proposals.service.ts` L56–L57). `metadata` is `null` when no row exists. | #372, #384: "the metadata anchor and its hash". | None. |
| Whether the hash matches the fetched file | Identity; anchor states | **No.** The response carries no match flag and drops the stored `error` column (`proposals.service.ts` L54–L60; `proposal-metadata.entity.ts` L36–L37). At sync, a manual fetch is hashed with blake2b-256 and a mismatch is discarded (`proposals-sync.worker.ts` L383–L392); the row then stores `error: { message: 'Metadata fetch/validation failed' }` (L255–L272), the same for unreachable and for mismatch. Metadata that Blockfrost returns is stored without a hash check in this code (L209–L218). | **None for governance actions.** #301 is the DRep's self-hosted metadata check. | Store and return an anchor state: matched, mismatched, unreachable, not valid JSON, no anchor. Source: anchor fetch at sync, hashing the fetched bytes. |
| Anchor body: title, abstract, motivation, rationale | Body | **Yes, raw.** `metadata.body` is the whole stored JSON (`proposals.service.ts` L58); the fields are under `body.body.*` when the file follows CIP-108. | #327 covers the "Title unavailable" case. | Optional: return the four fields by name. Markdown rendering is a frontend matter. |
| Deposit | Identity | **Yes.** `depositLovelace` (L72), nullable. | #372, #384: "the deposit". | None. |
| Return address | Identity | **Yes.** `returnStakeAddress` (L73), nullable. | Not found in a ticket. | None. |
| Proposer or entity behind the action | Identity / "Where it came from" | **No.** No proposer column. Only the return address and the anchor's own authors, if the file names any. | Not found in a build ticket. Entities are a design ticket (#364, "Cardano Entities"). #369 stores groups, and decides "The group is the organisation that submitted the governance action on chain". | For a known group: the curated table of #369. For anything else: the anchor's `authors`, or the submitting transaction's inputs; no source in the repo. |
| Lifecycle epochs with dates; expiry for an open action | Status and timeline | Epochs **yes** except submission; dates **no** (see list rows). | #372, #381 (mandate card: "the epochs and dates of submission and of the end"). | As in the list rows. |
| Which voting bodies vote on this action | Votes | **No.** Not returned. The rule exists only as a frontend table in `getThresholdsForType()` (`governanceThresholds.ts` L33–L116). | **#320**: "`votingBodies`: which of `drep`, `spo` and `committee` vote on it, from the action type." | Covered by #320. |
| DRep yes / no / abstain as stake percentages | Votes | **No on this endpoint.** `GET /proposals/:id` → `votes` holds counts of votes by role (`proposals.service.ts` L37–L50). Stake sums exist only on `GET /dreps/:voterId/gov-actions-votes` (`drep_yes_stake`, `drep_no_stake`, `drep_abstain_stake`, `drep_total_active_stake`; `dRep.repository.ts` L929–L931, L906–L915), summed from each DRep's voting power today (`dreps.voting_power_ada`). | **#320**: "For DReps and stake pools: yes and no as percentages of stake, and the threshold in force", using "the stake each DRep's vote carried at the time of the vote". It names yes and no, **not abstain**. | Yes and no are covered by #320. Abstain as a percentage is not written there: add it to #320 or to the new action endpoint. Source: `proposal_votes.voting_power_lovelace` (entity L54–L55), falling back to `drep_epoch_stake`. |
| Stake pool yes / no / abstain as stake percentages | Votes | **No.** Pool votes are stored with role `spo` (`governance-sync.worker.ts` L604), counted on `GET /proposals/:id` but never tallied by stake. No pool stake table exists in the repo. | **#320**: "Stake pool votes are never tallied… Tally them by stake for the action types pools vote on." Abstain not named. | Covered by #320 except abstain. A pool stake source is not named in #320: Blockfrost's vote rows may carry `voting_power` (the sync stores it for every role, L607), otherwise pool stake per epoch from Blockfrost or Koios (from memory, verify). |
| Committee yes / no / abstain by member count, and members seated | Votes | **Counts yes, seated no.** `votes.constitutional_committee.{yes,no,abstain}` on `GET /proposals/:id` (`proposals.service.ts` L46–L50). Members seated: not found anywhere in the repo. | **#320**: "For the committee: members seated, yes and no, and its threshold." | Covered by #320. Seated members need committee state for the deciding epoch: not in the index today (Blockfrost or Koios committee data; from memory, verify). |
| Threshold per voting body for this action type | Votes | **No.** The frontend computes it from `GET /dreps/epochs/latest/parameters`, which returns the latest epoch's parameters from Blockfrost (`drep.controller.ts` L89–L92; `dRep.repository.ts` L538–L546; `blockfrost.service.ts` L207–L212). `getThresholdsForType()` gives a parameter change the lowest of four DRep group thresholds and no pool threshold (`governanceThresholds.ts` L87–L104). No committee threshold anywhere. | **#320**: "Return the threshold in force for each body that votes"; "a closed action needs the parameters of the epoch it was decided in"; `null` when unknown. #328 deletes the frontend table. | Covered by #320. Note: #320 points at `backend/src/queries/getEpochParams.ts` as reading the node database; at this commit nothing imports that file, and the backend has one database connection (`db.module.ts` L10). Parameters per epoch must come from Blockfrost `/epochs/{n}/parameters` or be stored at sync. |
| Votes cast as counts, per body | Votes | **Yes.** `GET /proposals/:id` → `votes[role][vote]` (`proposals.service.ts` L37–L50), roles as synced from Blockfrost (`drep`, `spo`, `constitutional_committee`). | #320: "reuse it or replace it rather than adding a third tally". #372, #381, #384 ask for "the votes cast as numbers". | Keep the counts in the one tally function of #320. |
| Not-voted stake | Votes | **No.** Only derivable for DReps on the DRep votes endpoint as total minus the three sums, from today's stake. | **Not explicit.** #381 asks for "the sentence that stake which did not vote counts as No". #320 leaves the denominators to a governance check and does not list a not-voted field. | Add "not voted" stake per body to the tally of #320. Source: active stake of the deciding epoch (`drep_epoch_stake` for DReps; pools need a source). |
| Parameter change touches a security-relevant parameter | Votes (pool row) | **No.** | **#320**: "Decide this from the proposed parameter update in `governance_description`… never from the title, and return it as its own flag." | Covered by #320. |
| Decided in the bootstrap phase | Votes (DRep row) | **No.** | **#320**: "`bootstrapPhase`: whether the action was decided before DRep votes counted". | Covered by #320. Needs the protocol version of the deciding epoch. |
| Tally open or final | Votes label | **No.** | **#320**: "`tallyState`: open ('Tally so far') or final ('Final tally')." | Covered by #320. |
| Each withdrawal address with amount, and whether it is a script address | Treasury withdrawal | **No** as fields (see the list's withdrawal row). | **#372** asks for it on the budget proposal record: "each withdrawal address with its amount and whether it is a script address". It says to "Reuse the governance actions 1694.io already indexes", so the action index has to hold it. | Store withdrawals per action at sync; the script flag comes from the address's credential type. Source: Blockfrost. Return them on the action endpoint so #372 reads the same rows. |
| Amount awarded | Treasury withdrawal | **No.** | #371 (cycle figures) and #372 (per proposal: "requested, awarded, paid, each measured, reported, not published or not imported"). Spec 09 section 17.1: "Awarded: the enacted withdrawal". | Per action: the sum of its withdrawals once enacted. Source: the stored withdrawals. |
| Amount distributed | Treasury withdrawal | **No.** | **#372**: "paid, scheduled, paused, cancelled and what is in no matched contract; the contract it was read from; and a flag that the link from the action to the contract was matched". Keyed by proposal, not by action. | Read side per action. Source: the vendor contracts, read from the chain by 1694.io ([On-chain treasury tracking](../864-treasury-tracking.md), which replaces spec 09 decision 34), plus the reviewed action-to-project matches. |
| Amount returned to treasury, or "not attributable" | Treasury withdrawal | **No.** | **#372**: "A single Intersect proposal answers 'not attributable to one proposal' with the cycle's figure… A true `0` is returned only where the chain shows none for that record, with what was scanned." | Read side per action. Source: treasury donation field of transactions spending from the group's addresses (spec 09 section 17.1); per group and cycle for Intersect. |
| Stablecoin milestones completed | Treasury withdrawal | **No.** | **#372**: "return progress as milestones completed (3 of 12)… The research dataset holds no milestone counts for those contracts… build it from the contract data." | Same contracts source as distributed. No fixture exists. |
| Off-chain proposal(s) the action carries, and their group | Where it came from | **No.** `GET /actions-proposals/:id` relays one upstream record with nothing about the chain (`actions-proposals.service.ts` L177–L210). | **#372** gives the forward link: per proposal "the linked governance action if any". **#370**: each row says "whether it is linked to a governance action". The reverse lookup (action → proposals) is in no ticket. | New: given an action id, list the proposals linked to it with group and cycle. Source: the curated table of #369 plus the proposal records of #370 and #372. |
| Whether the action is a group's mandate, and for which cycle (label, order) | Where it came from | **No.** | **#369** stores per cycle "its mandate action, optional", "the group's own label, its position in the group's order". **#372** returns the mandate action for a cycle. Reverse lookup (action → "is the mandate of") is in no ticket. | New: reverse lookup from an action id. Source: curated table of #369. |
| Proposals funded under a mandate | Where it came from | **No.** | **#370** lists the proposals or awards of one group and cycle. Nothing lists them for an action. | New: for a mandate action, the proposals of its cycle (or a link to the filtered Off-chain list). Source: #369 and #370. |
| The group's own off-chain decision on a proposal, kept apart from the on-chain vote | Where it came from | **No.** Poll data is relayed raw from the upstream (`GET /actions-proposals/:id/polls`, `actions-proposals.service.ts` L272–L302) and summed in the browser. | **#369** stores the "decision mechanism: kind (DRep poll, DAO member vote, committee, operating group, none published)". **#359** (confidential) has the API compute the poll tallies. **#373** stores each poll's final result. | New: return the mechanism and its result beside each linked proposal on the action, labelled as the group's decision. Source: #369, #359, #373. |
| 1694.io link to the action | Links | **No** route exists (`frontend/src/app/[locale]/` has no `cardano-governance-actions`). | **#324**: adds the kind "governance action on 1694.io" and `governanceActionLinks(id, { network, view })`; "On the governance action page itself our link is omitted". **#374** adds the list placeholder and "no placeholder page" for one action. | Covered. The availability switch in #324 is turned on by the build of #361. |
| GovTool URL, both networks | Links | **Partly.** `ViewExternalGovAction` builds `${urls.govToolUrl}/governance_actions/${actionId}#${txIndex}` (`frontend/src/components/atoms/ViewExternalGovAction.tsx` L33). One host per deployment from `NEXT_PUBLIC_BASE_URL_GOVTOOL` (`frontend/src/constants/urls.ts` L6); `frontend/.env.example` holds a SanchoNet host. | **#324**: "One function builds every link that leaves 1694.io… so a preview page never links to mainnet"; hosts are "configuration, not constants in components". | Covered by #324. |
| AdaStat URL, both networks | Links | **Partly.** `${urls.adaStatUrl}/governances/${txHash \|\| actionId}` followed by the index zero-padded to two decimal digits (`ViewExternalGovAction.tsx` L40). No AdaStat host in `frontend/.env.example`. | **#324**: "The AdaStat link today appends a zero-padded index to the ID; the spec's table writes `adastat.net/governances/{id}`. Verify which one AdaStat serves." Spec 09 section 8.3 says the boards use two hexadecimal digits, "to confirm at build". | Covered by #324; the URL form is still an open check. |
| Explorer URL for the transaction, both networks | Links | **Partly.** Only `urls.cexplorerUrl` exists (`urls.ts` L8). No Cardanoscan pattern in the code. | **#324** (`externalUrl(kind, id, { network, explorer })`) with the explorer preference of **#323**; all patterns are an open check: "Open each of the eighteen combinations in a browser". | Covered by #324 and #323. |
| Governance action view preference | Links | **No.** | **#323** (stored value), **#325** (the control and its line), **#327** (card renders what the builder returns). | Covered. The sentence shown once the page is available and the label of the 1694.io link are still to be designed in #361. |
| Vote on GovTool call to action for an open action | Links | **No** on this page. | **#324**: "The builder supplies the link and marks it as a GovTool-only action; the look of the call to action comes from UI/UX 14". | Design in #361; link from #324. |

### 11.2a Who voted (the card and `/cardano-governance-actions/<governance action id>/votes`)

Added on 25 November 2026. Code read at the same commit.

| Data item | Shown where | Available today? (endpoint + field, path and line) | Covered by an existing build ticket? | New work needed (what, likely source) |
| --- | --- | --- | --- | --- |
| The votes cast on one action, one row per voter | Card, votes page | **Stored, not served.** Table `proposal_votes` holds `proposal_id`, `voter_role` (`constitutional_committee`, `drep`, `spo`), `voter`, `vote`, `tx_hash`, `cert_index`, `block_time` and `voting_power_lovelace`, one row per action and voter (`backend/src/entities/governance/proposal-vote.entity.ts` L13–L56; unique index on action and voter, L17). No endpoint lists them by action: `GET /proposals/:id` returns counts by role, and `GET /dreps/:voterId/gov-actions-votes` is per DRep | **None.** #319 and #320 are the DRep's votes and the tally | New paged endpoint over `proposal_votes` for one action: `body`, `vote`, `q`, `sort`, `page`, with the response shape of the other lists |
| Votes cast per voting body | Tabs, count line | **Partly.** `GET /proposals/:id` → `votes` counts by role (`proposals.service.ts` L37–L50) | None | Return yes, no and abstain per body with the action, and the filtered total with the votes list |
| The voter's name: DRep | Rows | **Yes, by join.** DRep names are in the DRep index that the directory reads | None | Join on the DRep ID |
| The voter's name: stake pool (ticker and name) | Rows | **No.** Not found: the index holds no pool names | None | Pool metadata by pool ID. Source: Blockfrost pool metadata (from memory, verify); store at sync |
| The voter's name: committee member | Rows | **No.** Nothing on chain names a member | None | A curated list of member names by cold and hot credential, per committee term. Source: the committee's published membership; to decide |
| Committee members who did not vote | Committee rows | **No.** The index stores votes, not the membership | None | The committee's members in the epoch the action was decided. Source: Blockfrost committee endpoint (from memory, verify) |
| The vote, and the vote it replaced | Vote column | **Partly.** The unique index keeps one row per action and voter, so an earlier vote is overwritten | None | Keep the earlier vote and its epoch when a vote is replaced, or drop "Changed from…" |
| Voting power the vote carried | Voting power column, default sort | **Partly.** `voting_power_lovelace` is nullable; `governance-sync.worker.ts` writes it from Blockfrost's `voting_power` (L607) and `drep-votes-sync.worker.ts` writes DRep votes without it (L103–L113). Whether it is the stake at the vote or at a later snapshot is not established | **#320** asks for "the stake each DRep's vote carried" for the tally | Fill it for every vote of every body, at one stated moment; index it for the sort |
| Epoch and date of the vote | Voted column, sorts | **Partly.** `block_time` is nullable and written only by `drep-votes-sync.worker.ts` (L103–L113), so pool and committee votes have none; no epoch | None | Epoch from the block time; the date as the other pages show it |
| The vote's rationale | Rationale column | **No** on this table: no anchor is stored with the vote. The DRep Votes tab reads rationales its own way (spec 07) | **#319** adds "the vote's own rationale" to the DRep votes API, for a DRep's votes only. None for pools and committee members | Store the vote's anchor address and hash at sync for all three bodies, or read #319's source per action. Source: Blockfrost vote metadata (from memory, verify) |
| Whether a DRep is script-based | "script" beside the ID | **Yes, by join**, as the directory's "scripted" badge | None | Join on the DRep ID |
| Search by name or ID | Votes page | **No** | None | Match the stored ID, and the name once names are joined |

### 11.3 Facts worth knowing before ticketing

1. **The 20-row cap.** `GET /proposals?query=` returns at most 20 rows, newest row first, with no page, no total and no way to list without a query string (`proposals.service.ts` L13–L25; `proposals.schemas.ts` L5–L7).
2. **Counts, not stake.** `GET /proposals/:id` → `votes` is a count of votes per role and choice (`proposals.service.ts` L37–L50). The only stake tally is on the DRep votes endpoint, and it sums each DRep's voting power today, so a closed action's tally moves when delegation moves (`dRep.repository.ts` L929–L931). #320 fixes this.
3. **Committee counts are dropped on the DRep votes endpoint.** The subquery counts them (`dRep.repository.ts` L932–L934) but the outer select does not pick them (L900–L915), so `cc_*` is always 0 there (L980–L982). `GET /proposals/:id` does return committee counts.
4. **The tally exists three times.** `proposals.service.ts` L37–L50, `dRep.repository.ts` L923–L938 and `governance.service.ts` L501–L526. #320 asks for one function.
5. **Name clash of `/proposals`.** The API path `/proposals` means on-chain governance actions. The page `/proposals` (`frontend/src/app/[locale]/proposals/page.tsx`) shows off-chain budget proposals, read from `/actions-proposals`. #374 moves the page to `/cardano-governance-proposals`; nothing renames the API path.
6. **How status is derived.** Not stored and not returned. The frontend's `getLifecycleStatus()` checks enacted, then ratified, then expired, then dropped, then compares the current epoch with `expiration_epoch` (`governanceThresholds.ts` L121–L142). The sync writes `ratifiedEpoch: data.ratified_epoch || null` and likewise for the others (`proposals-sync.worker.ts` L137–L141).
7. **Terminal actions are never re-read.** The sync skips any action that already has an enacted, expired or dropped epoch (`proposals-sync.worker.ts` L98–L105). A column added later (withdrawals, submission epoch) needs a backfill for those rows.
8. **What the entity stores for dates.** Five integer epochs (ratified, enacted, dropped, expired, expiration) and one timestamp, `block_time`, the submission transaction's time, nullable. `created_at` and `updated_at` are row times of the sync, not chain times (`proposal.entity.ts` L51–L79). No submission epoch.
9. **Epoch to date.** The only helper is private to `GovernanceService`, assumes 5-day epochs and defaults to a mainnet anchor (`governance.service.ts` L49–L63, L698–L722). Preview does not have 5-day epochs.
10. **Source of the index.** Blockfrost, through `queue-backend`: `proposals-sync` every 6 hours (list, one read per non-terminal action, then metadata), `governance-sync` daily (also metadata and votes), `drep-votes-sync` weekly (`recurring-jobs.json`). The db-sync query files in `backend/src/queries` that mention `gov_action_proposal` or `epoch_param` (`voterGovActions.ts`, `getProposalsViaQuery.ts`, `proposalMetadataByHash.ts`, `getEpochParams.ts`) are imported by nothing at this commit.
11. **Votes are synced only for some actions.** `governance-sync` picks actions with missing or failed metadata, or with a DRep vote lacking stake, 500 at a time (`governance-sync.worker.ts` L478–L495). `drep-votes-sync` writes DRep votes only, without stake (`drep-votes-sync.worker.ts` L103–L113). Whether pool and committee votes are complete for every action was not checked against a database; #320 carries a check on this.
12. **Anchor errors are stored and hidden.** `proposal_metadata.error` records a failed fetch or a missing anchor (`proposals-sync.worker.ts` L255–L289); `GET /proposals/:id` does not return it, and a failed row is retried on every run (L191).
13. **Pagination helpers that exist.** Backend: `pageNumber(fallback)` and `pageSize(fallback, max = 100)` in `backend/src/common/validation/primitives.ts` L26–L31, used by `/voters/:id/governance-actions` and `/actions-proposals`; the response shape `{ data, totalItems, currentPage, itemsPerPage, totalPages }` is used by `voter.service.ts` L334–L340 and `dRep.repository.ts` L948–L999. Frontend: `frontend/src/components/molecules/Pagination.tsx`. No shared query builder for paging was found.
14. **Current epoch.** `GET /misc/epochs/first` returns Blockfrost's latest epoch despite its name (`miscellaneous.service.ts` L27–L37). `GovernanceService.getCurrentEpoch()` caches it for an hour (`governance.service.ts` L994–L1019).
15. **`GET /misc/proposal/:hash/metadata`** read only the first page of Blockfrost's proposal list and matched by transaction hash (`miscellaneous.service.ts` L48–L68), so it missed most actions. [#628](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/628) removed it on 10 December 2026; action metadata comes from `GatewayActions.anchor()`.
16. **`GET /voters/:voterIdentity/governance-actions`** reads the same index and returns `title`, `abstract`, `rationale` and type per action, with `epoch_no: null` and `vote_rationale: null` (`voter.service.ts` L268–L340).
17. **Ticket gaps found.** No build ticket covers: the paged, filtered, sorted list API; counts per status; a server-side status field; title search; freshness for governance actions; the anchor hash-match state; withdrawals stored on the action; abstain and not-voted stake in the tally; the proposer; and the reverse lookups from an action to its proposals, group, cycle and mandate. #359 and #360 touch only budget proposal comments, poll responses and the GovTool sign-in.
18. **Outside APIs, from memory, to verify before ticketing.** Blockfrost documents per-proposal `withdrawals` and `parameters` endpoints and per-epoch parameters. Koios documents a proposal list with withdrawal data and a per-proposal voting summary with stake percentages for all three bodies. Neither was fetched for this file, and the repo has no Koios client.

## 12. Acceptance criteria for implementation

1. `/cardano-governance-actions` lists governance actions ten to a page, newest first, with the title from the anchor, type, status with the date that matters for it, group and cycle when known, and the withdrawal amount for a treasury withdrawal.
2. Search matches the title, the CIP-129 ID and the transaction hash. Type and status filter the list. Search, filters, sort and page are in the address, survive a reload and the back button, and an unknown value is dropped with a warning that names it.
3. The list is a table from 1024 px and cards below; a row or card is one link to the action's page and its copy button copies the whole governance action ID.
4. Loading, no actions, nothing matches, could not load and stale data each show what section 4.3 says. A stale list never shows a status as current without the stale badge.
5. `/cardano-governance-actions/<governance action id>` shows the head, status steps, votes, treasury withdrawal (that type only), where it came from, what it asks for, identity and the source card, in that order in one column and with Identity and the source card in the side column from 1024 px.
6. The votes card shows one row per voting body that votes on that type of action, each against its own threshold, and no row for a body that does not; an info action shows no threshold; a bootstrap-phase action says so in the DRep row. The page uses the tally component of spec 07 section 7.2.
7. Each status (voting, ratified, enacted, expired, dropped) reads without colour, with the epoch and date of each step reached and the expiry of an action still open.
8. A treasury withdrawal shows awarded, distributed and returned as section 5.5 says: a true 0 only where the chain shows none, "Not attributable" where a return cannot be tied to the action, the stub and its call to action where a figure is not published, milestones completed where the contract pays in a stablecoin.
9. "Where it came from" links back to the off-chain proposal and its group, keeps the group's own decision apart from the on-chain vote, names whose mandate an action is and for which cycle under the group's own label, lists the proposals funded under a mandate, and says so when no proposal is linked.
10. Every identifier is shown in full in the Identity card and copies whole. The anchor hash carries one of three states; an unreachable anchor and a mismatched hash show what section 5.8 says, and the rest of the page stays.
11. The link set follows section 6.1 for each of the three choices: on this page no 1694.io link; the chosen external view when GovTool or AdaStat is chosen; never the one not chosen. "Vote on GovTool ↗" is shown for an action in voting under all three choices, as the branded call to action. "View transaction ↗" follows the block explorer preference and is not changed by the governance action view.
12. The 1694.io link reads "View the action" wherever a governance action is linked, and the sentence under the preference is that of section 6.2 for the saved choice, from the change that makes the page available.
13. Mainnet and preview each link only to their own hosts.
14. Interface strings come from the translation files; titles, abstracts, group, cycle and proposal names are shown as published.
15. Headings, focus order, target sizes and announcements follow section 8.
16. The action's page has a "Who voted" card on every action with at least one vote: one tab for each voting body that votes on that type of action with its count of votes cast (a select button below 768 px), the five largest voters of the chosen body by voting power (every member for the Constitutional Committee, with "Did not vote" where that is so), and "View all … votes". With no votes it says so and shows no tabs.
17. `/cardano-governance-actions/<governance action id>/votes` lists the votes of one voting body ten to a page, largest voting power first, with the voter's name, short ID with a copy button for the whole ID, the vote as a word with a mark, the voting power for DReps and pools, the epoch and date, and the rationale link where the vote has one. The body, the vote filter, the search, the sort and the page are in the address.
18. A DRep's name opens the DRep profile; a pool and a committee member are not links. A vote that replaced an earlier one says what it replaced and when. A cycle label is shown exactly as the group wrote it, whether it is a year, a round name, a programme name or a version number.

## 13. Evidence and open limitations

### 13.1 Penpot source

File `1694.io 2.0`, id `567e025f-9099-812e-8008-f346ae1e37b3`.

**Page `25 Governance actions`**, id `1653a2bb-faea-579f-a6f7-60ba3a71f279`. First written at revisions 1936 to 1968 by a writer that only adds (185 boards). Written again at revisions 1969 to **2092**, after Darlington's three decisions of 25 November 2026: the 185 boards of the first write were deleted and added again in their final form, each with the "Who voted" card where it applies, and 44 boards were added; a fifth flow was set. The page was written twice in this pass: a voter's name cut to one line started three pixels to the right in the first native render, the generator was corrected, and the page was written again at revisions 2026 to 2066. The page now holds 229 boards and 53,133 objects. The read-back at revision 2092 was compared with the build object by object: 53,133 of 53,133 objects present, none extra, the order of the boards and of every parent's children identical; type, name, parent, box, fills, strokes, component and shape links, interactions, text and text style links equal on every object.

| Group | Families | Boards |
| --- | --- | --- |
| The list (`Actions…`) | 14: `Actions` (19), `Actions: search results` (4), `Actions: filters applied` (8), `Actions: type menu open` (4), `Actions: status menu open` (4), `Actions: sort open` (4), `Actions: first load` (4), `Actions: loading the next page` (4), `Actions: no actions yet` (4), `Actions: nothing matches` (4), `Actions: could not load` (4), `Actions: stale data` (4), `Actions: filter dropped from the address` (4), `Actions: ID copied` (4) | 75 |
| The governance action page (`Action…`) | 30: `Action` (19), `Action: a group’s mandate, an info action` (8), `Action: a mandate that is a lump sum, cycle named as a round` (3), `Action: a figure that is not published` (3), `Action: nothing returned to the treasury` (3), `Action: paid in a stablecoin, milestones (sample figures)` (3), `Action: in voting` (8), `Action: no votes yet` (3), `Action: ratified, a committee update` (3), `Action: expired, a parameter change` (3), `Action: dropped` (3), `Action: a parameter change that stake pools vote on` (3), `Action: a hard fork` (3), `Action: a new constitution` (3), `Action: a motion of no confidence` (3), `Action: an info action with no group` (3), `Action: decided in the bootstrap phase` (3), `Action: anchor file not reached` (3), `Action: anchor hash does not match` (3), `Action: GovTool chosen as the governance action view` (3), `Action: AdaStat chosen as the governance action view` (3), `Action: on the preview testnet` (3), `Action: a cycle labelled with a version number (sample)` (3), `Action: who voted, stake pools shown` (3), `Action: who voted, the committee shown` (3), `Action: ID copied` (3), `Action: stale data` (3), `Action: loading` (3), `Action: could not load` (3), `Action: unknown ID` (3) | 116 |
| The votes page (`Action votes…`) | 10: `Action votes` (8), `Action votes: stake pools` (3), `Action votes: Constitutional Committee` (3), `Action votes: vote menu open` (3), `Action votes: filtered by vote` (3), `Action votes: search results` (3), `Action votes: nothing matches` (3), `Action votes: no votes yet` (3), `Action votes: loading` (3), `Action votes: could not load` (3) | 35 |
| Reference sheet | 1: `Link rule and preference` (3) | 3 |

**Page `12 Prototype`**, in the same write: the two placeholder boards were deleted and added again under the same ids, at the same places in the row and in the layer order, with the designed pages as their contents (revisions 2067 and 2068); twelve boards were added to the right of the last board (to revision 2092); and one hotspot, the mandate card's "View the action" on the board `Proposal`, was pointed at the mandate action's board (revision 2025). The 3,746 objects of the fourteen boards read back equal to the build, with none extra, and no link on page 12 leads to a board that is not there. Page 12 went from 23,775 objects in 140 boards to 27,374 in 152. Nothing else on page 12 was changed, and no other page: the object count of each of the other 24 pages is the same before and after the write.

**Page `18 Budget proposals`**, written at revisions 2094 to **2105** on 26 November 2026: the twelve placeholder boards for these two pages were deleted and added again under the same ids and at the same places in the layer order, as the designed pages, in two new rows under the last board of the page. The 3,402 objects of the twelve boards read back equal to the build, with none extra; 288 component copies are linked to the live library and none is detached. The links into the twelve boards went from 492 to 498, none was lost, and no link on page 18 leads to a board that is not there. Page 18 went from 93,635 objects to 96,239; the object count of every other page is unchanged. Geometry and contrast on the twelve boards: 9,200 checks, 0 failed; text fit: 1,624 of 1,624. Penpot's own renderer drew 12 of the 12 boards at revision 2105, and none of their 1,624 text blocks is taller or wider than its box by more than 2 px. Three were looked at: the list at 1280 px light, and the action at 1280 px dark and 375 px light.

**Page `19 Budget proposals: languages`**, written at revisions 2106 to **2125** on 26 November 2026: twenty translated list/action placeholders were replaced under their existing ids and at their existing layer-order positions. The new boards start at y=136661, 240 px below the live page’s previous bottom, y=136421. All 5,595 objects read back equal to the build, with no extra descendants; all 480 component copies are linked to the live library, none detached, and no missing colour or text-style reference. Each board’s text and heading-layer names match its translated page-25 source. No incoming links existed or were added, and no dangling link exists. Content hashes of every other page and every non-target object on page 19 are unchanged; the root layer order is unchanged. Page 19 went from 33,124 objects to 37,459. No other board was rewritten, including live boards absent from this historical generator.

Geometry/contrast on the twenty replacements: **14,915 checks, 0 failed**; font-based text fit: **2,760 of 2,760**. Penpot’s own renderer drew **20 of 20** boards; none of the 2,760 native text blocks exceeded its box by more than 2 px. The ten lists were rendered after their final write at 2115, while the ten action boards were being written; the ten action boards were rendered after 2125. The read-back at 2125 verified the completed replacement.

**Rendered critique, page 19:** inspected the German desktop list and Japanese mobile list, the Vietnamese desktop action, the Japanese mobile action from top through footer, plus top sections of the Swahili/Vietnamese/Chinese mobile lists and German/Swahili/Vietnamese/Chinese mobile actions. Table columns, card hierarchy, long-name wrapping, identifier wrapping and footer separation showed no clipping or overlap in those inspected regions. The Swahili committee threshold wraps to a second line with sufficient space. Long mobile search hints intentionally ellipsize. Published titles/abstracts, identifiers and the English design-only sample-data annotation deliberately match page 25. This was not a pixel-by-pixel visual review of every board; all twenty were rendered and measured. Community translation review remains open.

**Page 19 evidence in Files:** read-back `05c399b7275d4dcc84fe17a8e4b8d312`; geometry/text-fit/reconciliation/visual-critique package `a25a3750695242f491a508a7929ced80`; native list renders `fcc4a7f6abc44974bf6ec99475d0227b`; native action renders `1c276501153f4e8abba49b3a2dfdaccf`. Generator/writer sources: `a902d512aad246b98c783538c45b1205`. The safe-write method is documented in the generator’s `page19-workflow.md`: read the live bottom/library, extract only the targeted groups, reconcile references, preflight every replacement, preserve ids/order, then verify object signatures and untouched-content hashes. Page 19 intentionally remains noninteractive. Native Penpot validation and production accessibility/behaviour are not established by this pass.


Every board of page 25 is built from the shared library of page `11 Library`: 4,236 component copies, each linked to a component that exists in the live library (Header, Footer, Button, Badge, Link, Breadcrumbs, Search field, Select button, Menu, Pagination, Alert, Network label), with 0 detached and 0 unresolved colour or text style links. Ticket #406 merged the duplicate Header and Footer variants after the generator was last used; the copies here are linked to the variants that survived (`current: second`; `width: desktop | mobile | wide`). **No new component is proposed.** The cards of this page (status steps, votes cast, who voted, the three facts, where it came from, identity) and the votes table are compositions of library parts, as the governance reference card is (spec 07 section 7). The tabs of "Who voted" are drawn as the profile's tabs are (spec 06). The boards of page 12 are flat copies, as every board of that page is.

Generator: `ga.py`, executed from the file's generator after `budget.py`, and `proto9.py` for page 12; they reuse the tally (`atally`), the bar and legend, the stub, the GovTool call to action, the group logos and the copy of pages 16 and 18, so those parts cannot drift from the boards they came from.

### 13.2 Checks

| Layer | Check | Result |
| --- | --- | --- |
| Structural | Containment, minimum size, overlap of controls and contrast on the build, with the lido-design geometry audit | 150,373 checks, 0 failed (containment 46,367; minimum size 46,367; non-overlap 27,952; contrast 29,687), on page 25 and the fourteen boards of page 12 |
| Structural | Every text against its box with the real font files | 28,234 of 28,234 texts fit |
| Structural | Component, colour and text style references against the live library; links stay on the page | 4,236 copies linked, 0 detached; 0 missing styles; 735 links on page 25 and 173 on the fourteen boards of page 12, 0 to another page and 0 to a board that is not there |
| Structural | Read-back against the build | 53,133 of 53,133 objects present, none extra, the order of the boards and of every parent's children identical; type, name, parent, box, fills, strokes, component and shape links, interactions, text and text style links equal on every object. |
| Visual | Rendered by Penpot's own renderer (`render.html`, headless Chromium) | 229 of 229 boards of page 25 and 14 of 14 of page 12, at revision 2092. Two boards of page 12 failed on the first attempt, while the file was being read back, and rendered on the second |
| Visual | Text blocks measured in the native render against their boxes | 26,228 text blocks on page 25 and 2,006 on page 12 measured in the native render: 0 taller or wider than its box by more than 2 px |
| Visual | Boards looked at by the designer of this pass | Twelve boards looked at in the native render: the votes page at 1280 px light and dark, 768 px and 375 px dark; the committee and vote-menu states; the action page at 1280 and 768 px; the version-label board; the committee card at 375 px; the German action page at 375 px; and the list and the action on page 12. One defect found and fixed (above); none open |
| Prototype | Links and flows | Declared and resolved in the file; **not executed** in Penpot's viewer in this pass |

### 13.3 Not checked, and open

- No independent design review, and Darlington has not seen the boards.
- Penpot's own validator (`debug.validate()`) was not run on the file after the write.
- Prototype journeys were not clicked through in Penpot's viewer. The entry points on pages 12 and 18 are wired (section 9).
- The five translations are unreviewed drafts by a model.
- No application behaviour, keyboard order, screen-reader output or WCAG conformance is established by a design file.
- The whole-file audits were not re-run: page 25 and the fourteen boards of page 12 were audited on their own.
- Page 19 remains a noninteractive language-review page; its five translations have not had native-speaker review.

## 14. Amendments to other specs, made in the same merge request

| Spec | Change |
| --- | --- |
| [01 — brief](01-redesign-brief.md) | The sitemap gains On chain and the governance action page under Proposals; the coverage matrix gains a row for them |
| [04 — wallet and ownership](04-wallet-and-ownership.md) section 15.10 | Rule 7: the sentences that replace the line once the page is live (section 6.2 here). Rule 9: the label is "View the action" |
| [07 — activity and governance](07-activity-and-governance.md) section 8 | The table row for the 1694.io link names its label and points here; rule 13's last sentence points to section 5.2 here |
| [09 — budget proposals](09-budget-proposals.md) section 3 | The two routes are no longer "placeholder" in the design: they are designed here. On page 12 the two placeholders were replaced by the designed pages on 25 November 2026, and on page 18 the twelve on 26 November 2026; the twenty translated placeholders of page 19 were replaced on 26 November 2026 |


## Currency glyph repair — 26 November 2026

Darlington reported missing ADA symbols on the governance-action designs. The text already used a dedicated Noto Sans run for U+20B3 (`₳`); the site’s Source Sans/Serif/Code fonts do not contain this glyph. The served Noto Sans font does contain a non-empty glyph. Inspection found stale text-layout `positionData` with compressed advances; clearing this cache restored the symbol in native Penpot renders without changing text, amounts, font choice or links.

A first six-node check on the desktop action list was written at revision 2129 and rendered before expanding the repair. Revisions 2130–2136 cleared cached positions on **1,752 further currency text objects on page 25** and **124 on page 12** (**1,882 total including the six-node check**). Governance-action copies on pages 18 and 19 had no cached currency positions requiring removal. Read-back confirmed unchanged text/content/links, other objects and layer order. Native mobile-dark action-list and desktop-light action-detail renders show the repaired symbols. This is a design-source repair, not a production application change or a claim of file-wide font correctness.

Method: read the live page; select only currency-bearing text under the governance-action boards; remove `positionData`; replace each text object under the same ID, parent and layer index in a guarded change batch; verify untargeted object hashes and ordering. Never delete the `₳` characters or silently replace the numeric values. Renderer evidence is indexed with the [#362 evidence](evidence/362/index.json), which was being prepared when this regression was reported.

## 15. Tally sample correction, 29 November 2026 (#439)

The tally sample correction in [spec 07 section 18.1](07-activity-and-governance.md#181-remaining-page-completion-29-november-2026-revision-2397) was read back at Penpot **revision 2397**, from a fresh 2387 baseline. Page `25 Governance actions` has **162 corrected sentences across 107 boards**; existing board IDs, links, source data outside the rendered tally samples and unrelated shapes are preserved. Its prototype copies on page 12 and translated copies on page 19 are corrected in the same scoped pass. This does not change application code or the raw cast-vote figures.

Yes/No samples are complementary, committee No includes unvoted seated members, four zero-denominator samples across page 12/page 25 are unavailable rows without bars or counts, and the two segments and threshold mark follow spec 07. Whole-file structural checks pass. Native page-25 coverage includes default Action at 1536 dark, 1280 light, 768 light and 375 dark, plus no-votes at 375 light and the mandate/info action at 1280 light. All six render; native text-fit measurement has no failures, and their tally crops were inspected. This is representative visual coverage, not a new review of every action board or execution of every journey. The source, exact readbacks, renders, standalone tally prototype and remaining limitations are linked from spec 07 section 18.1.
