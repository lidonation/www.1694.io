# 17 — Entities: the directory, public profiles, claiming and wallet links

Design specification for [#364](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/364). **Design only:** this document does not implement or validate the application. No route, model, endpoint or integration described here exists yet.

| | |
| --- | --- |
| Status | Draft for Darlington's review. The boards are drawn, rendered and checked as section 20 records. The 18 decisions of section 15.2 were **accepted by Darlington on 2 December 2026**, with the address changed to `/cardano-treasury-funded-entities` (section 15.1). The build tickets are `[UI Build 13.1]` to `[UI Build 13.29]` |
| Target | Branch from and merge into **`release/2.0.0`** |
| Code baseline | The facts of section 2 are the ticket's, read at `release/2.0.0` `40888d98c3229823b4d87eb37dcdc0a028833bfd`; they were **not read again** in this pass and nothing was run against a live service. This document was written on `release/2.0.0` at `034e712c14a8454532cd4546e910a2e903c0c453` |
| Dependencies | [01 — brief](01-redesign-brief.md) (coverage, section 7), [03 — system and shell](03-design-system-and-shell.md) (footer and mobile menu, section 4.2), [04 — wallet and ownership](04-wallet-and-ownership.md) (the three kinds of step, section 2; offline signing, section 5; the ownership band, section 7; who can do what, section 8; explorer links, section 15.5), [06 — profiles](06-profiles-and-metadata.md) (edit, review, publish, section 6), [09 — budget proposals](09-budget-proposals.md) (what linking a wallet proves, section 10.1; figures by source, section 6.2a; the stub), [14 — governance actions](14-governance-actions.md), [15 — MBOs & Groups](15-mbos-and-groups.md) |
| Decisions | Darlington, 19 to 21 November 2026, as recorded in the ticket: section 15.1. 2 December 2026: the 18 decisions of section 15.2 accepted, the address, the sender of the claim email and who reviews |
| Design source | Penpot `1694.io 2.0` (file `567e025f-9099-812e-8008-f346ae1e37b3`), new page **`28 Entities`** (id `335512cc-77ed-555d-8c1f-ce5af55d20e7`), and new boards on page `12 Prototype`: section 20.1. **Current at revision 3394** after [UI Build 13.27] ([#522](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/522)): the library parts of section 16 on page `11 Library`, every part of page 28 linked where a variant exists, the address corrected, and the placeholders of pages 18 and 19 replaced (section 20.1, "#522") |

Paths are relative to the repository root. Requirements are proposed build behaviour unless explicitly identified as existing.

**Real and sample data on the boards.** Four names are real: Intersect, Amaru, Cardano Builder DAO and AlphaGrowth, with their kinds, their logos (shown with the permission recorded in spec 09) and their counts of actions and proposals, all from the research dataset of 19 November 2026 and not read again. **Every other entity, person, action, proposal, address, link, date and figure on the boards is invented for the design**, and no real entity has claimed a profile: each board carries a design note saying which it is. The board `Entity: also a group` uses Intersect's name, kind, logo and website; the governance actions listed on it and its "Not claimed" status are illustrations.

## 1. Scope and boundaries

A visitor follows the footer link **Cardano Entities** to find out who is behind a governance action or a funding proposal, and what happened to the money. An organisation or a person can claim its profile, add what the public record cannot supply, and show that it controls an address behind one of its actions.

In scope: the directory, the public profile of one entity, claiming a profile and the states of a claim, raising a dispute, the two tabs that need signing in (Edit details, Linked wallets), the public Record tab, linking a wallet by a signed message or by a transaction, how the governance action page and the proposal page name an entity, the stub for a figure that is not published, and the data contract.

Out of scope, each with the place that owns it:

- **The screens a person at Lido Nation uses** to read a claim, a dispute, a change that waits for review, a Plutus script or a link to revoke: [spec 18](18-review.md) ([#494](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/494)).
- The group page, its funding process and the four aggregate figures: [spec 15](15-mbos-and-groups.md) and [spec 09](09-budget-proposals.md).
- The governance action page and the proposal page themselves: specs 14 and 09. This spec adds one line to each (section 9).
- The DRep profile and its claim: [spec 06](06-profiles-and-metadata.md). An entity that is also a DRep links to it and is not merged into it.
- Naming the donor of a treasury donation ([#490](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/490)), which reuses the proof pattern of section 8.
- ADA Handles ([#363](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/363)): a handle is display only and is never proof of anything.

## 2. What exists today

From the ticket, read at `40888d98`; not exercised against a running service, and not read again here.

- **There is no entity.** No entity, organisation or submitter profile exists in the routes, the API or the data, and nothing links a governance action to a real-world identity. The route `/cardano-funded-entities` and its footer and mobile-menu links exist as a placeholder page.
- **What is stored about an action's submitter.** The [`Proposal` entity](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/entities/governance/proposal.entity.ts#L22-81) stores the deposit and the [stake address the deposit is returned to](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/entities/governance/proposal.entity.ts#L45-49). It stores no submitting key and, for a treasury withdrawal, no amount and no recipient address.
- **Message signing.** Sign-in asks the wallet to sign a message with the stake key ([`signData`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/auth/providers/cardanoMeshProvider.ts#L170-181)) and the backend checks it ([`verifyHotWalletSignature()` and `verifyLoginFileSignature()`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/auth/auth.service.ts#L105-180)). The signed text is the fixed "Please verify your identity": it names no profile, no action and no time, so it cannot be a proof of a link.
- **Claiming.** The only claim is a DRep's: [`Drep.isClaimed`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/entities/governance/drep.entity.ts#L66-67), set from stored [`Signature`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/entities/signatures.entity.ts) rows.

## 3. What an entity is, and how it relates to what is already designed

An **entity** is any group or person with a real-world identity (a company, a name, a logo, socials, a website) tied to submitted governance actions or funding proposals. It answers "who is behind this, and what happened to the money". Drawn on the sheet `Reference: how entities relate`.

| Page | Address | How it relates to the entity profile |
| --- | --- | --- |
| Governance action page (spec 14) | `/cardano-governance-actions/<id>` | Names the entity behind the action and links to its profile (section 9). The profile lists the action back |
| Off-chain proposal page (spec 09) | `/cardano-governance-proposals/<id>` | Names the entity that submitted the proposal and links to its profile. The profile lists the proposal back |
| Group page (spec 15) | `/cardano-mbos-groups/<slug>` | A group *runs a funding process*; an entity *submitted or received*. An organisation that is both has **two pages**, each linking to the other (decided 20 November 2026). No fact is on both |
| DRep profile (spec 06) | `/dreps/<DRep ID>` | An entity that is also a DRep links to its DRep profile. The two are never merged: a DRep profile is claimed by the wallet that controls the DRep ID, an entity profile by an approved claim |

**An organisation that is both a group and an entity: the one page each fact lives on.**

| Fact | Lives on |
| --- | --- |
| Name, logo, description, official links and socials | Entity profile |
| Claim status, claimed details, linked wallets and the record of changes | Entity profile |
| Governance actions tied to the organisation itself | Entity profile |
| Funding process, cycles, steps and decision mechanism | Group page |
| Mandate actions | Group page |
| Proposals in its cycles | Group page |
| Received, awarded, distributed and returned to the treasury (the four aggregate figures) | Group page |

Where one page needs a fact the other holds, it shows a **link block** to the other page and does not restate the fact, so the same figure never appears with two values. On the entity profile of such an organisation the sections "Off-chain proposals" and "Funds" are one link block (board `Entity: also a group`); the group page shows one to the entity profile, as spec 15 section 4.1 already allows.

## 4. Routes and URL parameters

The footer label was decided on 20 November 2026. The address was decided on 2 December 2026 and replaces the `/cardano-funded-entities` of 20 November: **the old address and everything under it redirects permanently to the new one**, as `/proposals` does to `/cardano-governance-proposals`.

| Address | Page | Browser title |
| --- | --- | --- |
| `/cardano-treasury-funded-entities` | Directory | Cardano Entities · 1694.io |
| `/cardano-treasury-funded-entities/<slug>` | Entity profile, tab Profile | `<Name>` · Cardano Entities · 1694.io |
| `/cardano-treasury-funded-entities/<slug>/record` | Tab Record (public) | Record · `<Name>` · … |
| `/cardano-treasury-funded-entities/<slug>/edit` | Tab Edit details (approved claimant only) | Edit details · `<Name>` · … |
| `/cardano-treasury-funded-entities/<slug>/wallets` | Tab Linked wallets (approved claimant only) | Linked wallets · `<Name>` · … |
| `/cardano-treasury-funded-entities/<slug>/claim` | Claim the profile (signed in) | Claim · `<Name>` · … |
| `/cardano-treasury-funded-entities/<slug>/dispute` | Raise a dispute (no sign-in) | Raise a dispute · `<Name>` · … |

- `<slug>` is lower-case words joined by hyphens, made from the name when the entity is created and **never changed by a later change of name**; a merge of two entities redirects the slug that goes away. An unknown slug is a real not-found page (board `Entity: unknown address`), never another entity.
- Directory parameters: `?q=<text>` (names only, trimmed, case-insensitive), `?kind=<kind>`, `?profile=claimed|unclaimed`, `?page=<n>`. They combine with AND. The address is the state: nothing is restored from storage. An unknown value is dropped by replacing the address, with the inline notice of spec 15 section 2.
- `/edit` and `/wallets` opened by anyone but the approved claimant show the profile with the band "You do not manage this profile" (or the sign-in band): they never show a disabled form.
- Breadcrumbs: Home / Cardano Entities / `<Name>` (/ the page, on claim and dispute).
- Reached from the **footer link only** ("Cardano Entities"), and from the "More on 1694.io" rows of the mobile menu (spec 03 section 4.2). It is not in the header or its menus.

## 5. The directory

Boards `Entities…`. Regions in reading order:

1. Shell and breadcrumb.
2. `h1` **Cardano Entities** and one sentence: "The people and organisations behind Cardano governance actions and funding proposals: who they are, what they submitted, and what happened to the money."
3. Controls: search by name; **All kinds**; **All profiles** (Claimed / Not claimed); sort, **Name: A to Z** only (no ranking by money, as spec 15).
4. The count ("512 entities"), where the list comes from and when it was read ("Built from the public record · read 2 December 2026"), and "Being listed is not an endorsement, and the list is not complete."
5. The cards: four across at 1536 px, three from 1024, two from 768, one below. 24 to a page, then the library's Pagination.

**The entity card** (proposed library component, section 16). The logo where 1694.io has permission to show it, otherwise a tile with the entity's initials; the name on up to two lines; the kind in words; the status (section 6.2); the number of governance actions and of off-chain proposals tied to it; and one headline figure, **Awarded**, where it is known. Awarded adds every program together (treasury withdrawals, off-chain programs, Project Catalyst), one line per currency, never converted. An agreement counts at its full price, or at what it paid when no price is known or it paid more. The card names what the total leaves out: awards with no published amount, awards shared with another entity, or Project Catalyst while it cannot be read. The order is by all ada, then by dollars (USD and USDM together), because we hold no ada price. Where it is not published the card shows the stub's badge with no call to action (section 10); for an organisation that is also a group it says "Figures are on its group page". The whole card is one link to the profile, with "View profile" as its visible text.

| State | Board | What is shown |
| --- | --- | --- |
| Default, five hundred entities | `Entities` | 24 cards, pagination "Page 1 of 22 · 24 per page" |
| Five entities | `Entities: five entities` | One or two rows, the count, no pagination |
| Loading | `Entities: loading` | "Loading entities…" and card placeholders; controls present |
| Could not load | `Entities: could not load` | A panel with what happened and Try again; no controls |
| Stale | `Entities: stale` | A warning with the date of the last read, above the list |
| No entities | `Entities: no entities` | A panel, and a link to governance actions |
| Nothing matches | `Entities: nothing matches` | "0 of 512 entities", the term quoted, Clear search |
| Filtered | `Entities: filtered` | The term in the field with a clear button, the chosen filter, "n of 512 entities", Reset filters |

## 6. The entity profile

Boards `Entity…`.

### 6.1 Regions, in order

1. Shell and breadcrumb.
2. **Head:** logo or initials tile, the name as `h1`, the kind, the status with one sentence that says what it means ("Built from the public record. Nobody from Kijani Labs has claimed this profile." / "Claimed on 14 November 2026. A person at Lido Nation checked the claim." / "Claimed on 14 November 2026. 2 wallets linked.").
3. **The band** (section 6.3), on the Profile tab only.
4. **Tabs:** Profile, Record. An approved claimant also has Edit details and Linked wallets. With four tabs the row becomes the "Section" select below 768 px (spec 06).
5. The content. From 1024 px it is two columns, about two thirds and one third. In the document the order is Identity, Governance actions, Off-chain proposals, Funds, Linked wallets, Also on 1694.io, Raise a dispute; below 1024 px that is the visual order too, and from 1024 px Identity, Linked wallets, Also on 1694.io and the dispute link form the right-hand column.

| Section | Content |
| --- | --- |
| **Identity** | About (the entity's own words, in the language it wrote them, never translated), then each official link: Website, X, GitHub, Cardano Forum. Every external link carries ↗ and "Leaves 1694.io" in its accessible name. **Under every detail, where it came from and when:** "From the public record · read 2 December 2026" or "From the entity · 14 November 2026". Last line: "Logo from the entity's public website or profile." for a logo read from the public record, "Logo shown with permission." for a logo the entity uploaded, or "No logo: we show a logo only with permission." |
| **Governance actions (n)** | The action card of spec 09 in its short form: type and status badges, the title on up to two lines, the id, "Tied to this entity by the action’s own metadata / the public record / a person at Lido Nation" with the date, and **View the action** to the governance action page. Three are shown, then "All n governance actions". With none: the panel of `Entity: no governance action yet` |
| **Off-chain proposals (n)** | One row per proposal: the title as a link to the proposal page, the group and the cycle under the group's own label, the status under the group's own step name. Three, then "All n proposals". For an organisation that is also a group: the link block, and no list |
| **Funds** | First **Awarded by all programs**, the same totals as the card. Then Awarded, Distributed, Returned to the treasury, each with its source and date (section 10). The rules of spec 09 apply unchanged: an entity paid only in stablecoins shows **Milestones completed** ("3 of 8") with the amount paid under it, and one paid in ada too shows an amount for each asset (#872); a project shared with others is listed whole under **Shared projects**, in no total; USDM agreements have no card of their own: they count in **Awarded by all programs**, never converted to ada, and that total stands alone for an entity with nothing in ada (#884); a return that cannot be split reads **Not attributable**; a true 0 is shown only where the chain shows none. For an organisation that is also a group: the link block, and no figures |
| **Linked wallets** | Section 8.5. With none: "No wallet linked." |
| **Also on 1694.io** | Link blocks to the group page and to each linked DRep's profile, where there is one. With several DReps, each block also shows its DRep ID |
| **Raise a dispute** | "Something wrong on this page? Raise a dispute. A person at Lido Nation handles every dispute." |

### 6.2 Status, never by colour alone

Three states, as a badge beside the name and on every card. Each has its own words and its own mark (proposed library component **Entity status**):

| State | Words | Mark | Ground |
| --- | --- | --- | --- |
| Unclaimed | Not claimed | A ring | Outline |
| Claimed | Claimed | A dot | Neutral fill |
| Claimed, with at least one link in force | Claimed · wallet linked | A tick | Success tint |

**The word "verified" is not used for an entity, a claim or a link** (decision 4). The ticket calls the third state "claimed with at least one verified wallet"; requirement 1 of section 8 forbids "verified" for a link, and a status that said it would undo that. A link that is only "Last confirmed" (older than 12 months) still counts for this status.

### 6.3 The band: the ownership pattern of spec 04, with an entity's conditions

One pattern, the six-state band of [spec 04 section 7](04-wallet-and-ownership.md#7-ownership). What differs is the condition: the answer to "do you manage this profile" is **an approved claim held by the session's account**, decided on the server, and never a wallet's control of anything.

| State | Condition | What is shown | Actions |
| --- | --- | --- | --- |
| Visitor, unclaimed | Not signed in, or signed in with no claim; profile unclaimed | "Is this you?" and how a claim is checked | Claim this profile |
| Visitor, claim pending | A claim is submitted or in review | "A claim on this profile is being checked. Nothing a claimant entered is shown until a person at Lido Nation approves the claim." | None |
| Visitor, claimed | Profile claimed | No band | None |
| Checking | Signed in, the answer is loading | "Checking whether you manage this profile…" and placeholders | None yet |
| Not the manager | Signed in, another account's claim was approved | Says so, names the signed-in address; reading is unaffected | None |
| Manager | The session's account holds the approved claim | "You manage this profile … A linked wallet never decides who may edit: your approved claim does." | Edit details, Link a wallet; the two owner tabs |
| Unavailable | The check failed | Warning: editing is off until it can be checked; reading is not affected | Try again |
| Claimant: sent / in review / approved / declined | The session's own claim, in that state | Section 7.3 | Section 7.3 |

Owner tabs and owner actions are **absent, not disabled**, while the state is Checking or Unavailable (boards `Entity: signed in, checking` and `Entity: could not check who manages it` show two tabs).

### 6.4 Page states

`Entity: loading` (placeholders for the head and three sections), `Entity: could not load` (a panel and Try again; the breadcrumb keeps the name it was asked for), `Entity: stale` (a warning with the date of the last read, under the head), `Entity: unknown address` (not found, with a link to the directory), `Entity: long content` (an 88-character name, a description in two languages, a link that does not fit one line, a nine-digit amount, three links).

## 7. Claiming a profile, and disputes

Boards `Claim…`, `Dispute…` and the four `Entity: your claim …` boards.

### 7.1 Who may start a claim, and what a claim is tied to

Anyone signed in may start a claim on an unclaimed profile. **Signing in shows only that the person holds a wallet; it does not show that they represent the organisation.** The page says so in its first paragraph. A claim is therefore tied to the real organisation by two things the organisation itself controls, both read by a person (decision 5):

1. **An email address at the organisation's own domain**, the domain the public record names. 1694.io sends a link to it; the claim is not read until it is confirmed.
2. **A claim code published where the organisation speaks for itself**: a page on its website or a post from one of its official accounts. The page issues the code (`1694-claim-7Q4K-M2XD` on the boards) and asks for the link.

The form also asks for the claimant's name, their role, an optional note, and the statement "I am authorised to manage this profile for …". A person or a group with no domain uses the note to say how else the claim can be checked; the reviewer decides. **A display name, a logo or an ADA Handle is never accepted as evidence**, and no wallet proof starts, supports or approves a claim (requirement 3).

### 7.2 The steps

Two steps, as the profile editor of spec 06: **1 Your claim**, **2 Review and send**.

| Board | What it shows |
| --- | --- |
| `Claim: sign in first` | The page for a visitor: what a claim is, and Sign in (the sign-in of spec 04; the claim continues after it) |
| `Claim a profile` | The form, with "What we check" beside it from 1024 px and under it below |
| `Claim: validation errors` | A summary at the top, and the message under each field: an address that is not at the domain, a link without `https://`, the statement not ticked |
| `Claim: review and send` | Everything entered, the signed-in address, "None of it is public: only the reviewer at Lido Nation reads it.", Send claim and Back |
| `Claim: could not send` | The review step with an error: nothing was sent, what was entered is kept on the device |
| `Claim: sent` | "Your claim was sent … Until then the profile does not change, and nothing you entered is public." |

### 7.3 The states of a claim

A claim is reviewed by a person at Lido Nation before it takes effect (decided 20 November 2026). Its four states, for the claimant and for a visitor:

| State | The claimant sees (band on the profile) | A visitor sees |
| --- | --- | --- |
| Submitted | "Your claim was sent … A person at Lido Nation has not started on it yet. Nothing you entered is public." View your claim | "A claim on this profile is being checked." The profile shows the public record only |
| In review | "Your claim is being checked", when it started, the address the reviewer may write to. View your claim | The same line as Submitted |
| Approved | "Your claim was approved … You now manage this profile: add your details, then link a wallet if you want to." Edit details, Link a wallet | The status becomes Claimed, with the date |
| Declined | "Your claim was declined", the date and **the reason in the reviewer's words**. Start a new claim; Ask for another look (opens a dispute) | **Nothing.** The profile is unclaimed, with "Is this you?" |

Nothing a claimant entered is shown as the entity's own before approval. No time is promised for a review.

### 7.4 Disputes

Disputes are handled by a person (decided 20 November 2026). Every profile carries "Raise a dispute". The form (`Dispute`) asks what it is about (the profile is managed by the wrong people; a detail is wrong; a linked wallet should not be here; an action or proposal is tied to the wrong entity; something else), what is wrong and how it can be checked, and where the person can be reached. It needs no sign-in. `Dispute: sent` says a person at Lido Nation will handle it and that the profile does not change until they decide. **A dispute is not shown on the profile** (decision 7): a public mark would let anyone put an accusation on any entity's page. What a reviewer changes as a result appears in the Record.

## 8. Linking a wallet: what proves what

Boards `Linked wallets…`, `Link a wallet…` and `Withdraw a link`. The method was decided on conditions on 21 November 2026; the assessment is [spec 09 section 10.1](09-budget-proposals.md) and is not repeated. In one sentence: **a link shows that, on the date shown, whoever answered held the keys that control the stake address a governance action's deposit returns to. It does not show who wrote or submitted the action, who was paid by it, or that the entity is who it says.**

### 8.1 The twelve requirements, and where each is drawn

A design or build that drops one is not the method that was approved.

| # | Requirement | Where it is drawn |
| --- | --- | --- |
| 1 | The statement says what was proved and no more: "Controls the address this action’s deposit returns to", the method and the date, and under it "This does not show who wrote or submitted the action." The words verified, owner, submitter and author are not used for a link | Every linked-wallet row, on the profile and on the owner tab; "What readers will see" in each dialog before anything is signed |
| 2 | A shared address is said to be shared, with the count | "This address is also the return address of 66 other governance actions." (`Entity: claimed, wallet linked`) |
| 3 | A proof gives no permission and attributes nothing | The band of the manager says it; the lead of the Linked wallets tab says it; the only actions offered are those the public record already ties to the entity; "An action that is not listed" goes to a person |
| 4 | The challenge is issued by the server to a signed-in session whose claim is approved, as plain text | `Link a wallet: signed message`, "The message your wallet will show" (section 8.3) |
| 5 | The server checks all of it | Build; the failures have boards (another address signed; challenge expired) |
| 6 | A sign-in signature is never a proof | Build; acceptance criterion |
| 7 | A key address is never asked for a transaction | The choice of action names the method per address. `Link a wallet: an address that cannot sign a message` offers offline signing and no transaction |
| 8 | A script address proves control with a transaction the ledger required the credential to authorise | `Link a wallet: script address, what to include` |
| 9 | The transaction is the entity's own; the cost is stated first | `Link a wallet: script address, cost first`, before the challenge is issued |
| 10 | Only a native script is accepted automatically | `Link a wallet: Plutus script, review by a person` |
| 11 | A link can end; it shows its date; "Last confirmed" after 12 months | `Withdraw a link`; the states of section 8.5; the Record |
| 12 | A figure the entity supplies stays the entity's own | "Figure from Kijani Labs · 20 November 2026" (section 10) |

### 8.2 The flow

1. **Linked wallets** tab, **Link a wallet**.
2. **Choose the governance action** (`Link a wallet: choose the action`). Each row: the action's title, its deposit return address, the kind of address and the one method offered for it: "Key address · Signed message · no fee" or "Native script address · On-chain transaction · network fee". Last row: "An action that is not listed. A person at Lido Nation checks it before anything is published."
3. **A key address:** the dialog `signed message` (badge "Signature · no fee", the network label), then `waiting for wallet`, then one of `linked`, `cancelled in the wallet`, `failed, another address signed`, `challenge expired`. "My wallet cannot sign with the stake key" opens offline signing: download the challenge, sign it with the stake key (CIP-8), upload the signature, as the login-file flow of spec 04 section 5. If that is not possible either, no link is made.
4. **A native script address:** `cost first` (badge "Transaction · network fee"; the fee; the refundable deposit where the reward account is not registered; "1694.io charges nothing"), **Issue the challenge**, then `what to include`, then `transaction found` with three steps (found in a block; authorised by the return address; deep enough not to be rolled back), then `linked by transaction` or `transaction refused`.
5. **A Plutus script address:** `review by a person`. No link is published until a reviewer has read the script.

Every dialog that leads to a link shows **"What readers will see"**, the exact public statement, before anything is signed or sent. Cancel always says what was left unchanged ("Nothing was linked").

### 8.3 The challenge, as the wallet shows it

Plain text, in this order, one item a line. **It is in English in every locale and is compared byte for byte** (decision 10); the page around it explains it in the reader's language.

```
1694.io: control of a stake address
Site: https://www.1694.io
Network: Cardano mainnet
Entity: Kijani Labs (ent_7q4km2xd)
Governance action: gov_action1…        (the whole id)
Stake address: stake1u…                (the whole address)
Nonce: 041608b12596a19178d9434cf1a2c4bc   (128 bits, single use)
Issued: 2026-12-02T18:40:00Z
Expires: 2026-12-02T18:50:00Z
Sign this only on 1694.io.
```

A signed message expires 10 minutes after it is issued; the dialog says so under the text.

### 8.4 The transaction of a script address

The dialog shows what the transaction must include:

1. One of: a withdrawal of the whole balance of that reward account (₳ 0 where it is empty and the account is registered), a delegation, a deregistration, or a registration that carries a deposit. The registration that needs no witness does not count.
2. This metadata, exactly (label `1694`, decision 11):

```
{ "1694": {
    "entity": "ent_7q4km2xd",
    "action": ["<transaction hash of the governance action>", 0],
    "nonce": "041608b12596a19178d9434cf1a2c4bc"
} }
```

The action is given as its transaction hash and index, not as the `gov_action1…` id: one metadata string holds at most 64 bytes, and that id is longer.

3. It must be included in a block after the challenge was issued and before it expires, 7 days later.

1694.io shows what to include and does not build, sign or submit the transaction.

**Verified on Preview, 6 December 2026** ([#519](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/519), evidence in [`docs/implementation/519-preview-proof`](../../implementation/519-preview-proof/README.md)). Four transactions carrying this metadata were accepted, and the ledger refused each one when the script's witness was removed: a ₳ 0 withdrawal from the registered reward account (fees 180,945 to 181,385 lovelace), a vote delegation (certificate tag 9), a deregistration with its refund (tag 8, −₳ 2 deposit) and a registration carrying its deposit (tag 7, +₳ 2). The authenticated internal gateway (`GET /txs/{hash}`, `/txs/{hash}/cbor`, `/txs/{hash}/metadata`, `/blocks/latest`, `/metadata/txs/labels/1694`) returns enough to check all four, and to refuse the three on-chain lookalikes: a plain payment carrying the same map (and a native script only in its auxiliary data), the legacy registration that needs no witness (tag 0), and the DRep claim's text value under label `1694`. A metadata match alone is never proof. Pool delegation, legacy deregistration and the combined certificates were not tried and are not accepted.

**How the build checks it** ([#520](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/520)): a job in the queue backend reads label `1694` newest first every two minutes while a challenge is open, and checks each candidate against the full transaction CBOR, never the metadata alone:

1. **Found in a block** after the challenge was issued and before it expired; the metadata is exactly the map above, with these three keys and no other.
2. **Authorised by the return address:** the body carries one of the four operations on the return credential, the transaction is valid (a failed Plutus phase applies no body), and a native script's own witness is in the witness set.
3. **Deep enough:** at least **432 canonical successor blocks on Preview**, not counting the block that included it (Preview's security parameter k; approved by Darlington on 6 December 2026). Mainnet has no number yet, so the route is not offered there until one is set (`WALLET_LINK_MAINNET_CONFIRMATIONS`).

The cost stated first is the largest fee measured, **181,385 lovelace**, plus the refundable **₳ 2** deposit where the reward account is not registered; 1694.io charges nothing. A refused transaction says why: `not_authorised` (the credential did not have to authorise it), `before_challenge`, `after_expiry`, `rolled_back` (after expiry), `metadata_differs`. A transaction rolled back while the challenge lives returns the link to Proof pending; nothing was ever public, because a link is published only after the depth check. Chain evidence that is missing or unavailable decides nothing. A Plutus script's transaction that passes all three steps waits for a person (spec 18 section 5.4) and is never linked automatically.

### 8.5 A linked wallet, in public and for the manager

**In public** (proposed library component **Linked wallet**): the stake address, shortened, with copy; the statement; the action's title as a link to its page; the method and "Proved 20 November 2026"; the shared-address line where it applies; "This does not show who wrote or submitted the action."; **View address ↗** to the reader's explorer (spec 04 section 15.5). A link not proved again within 12 months carries the outline badge "Last confirmed 14 November 2025" and no "Proved" date, in the neutral style.

**For the manager** (the Linked wallets tab), each link has a state, in words and with its own mark:

| State | Label | Shown with | Actions |
| --- | --- | --- | --- |
| In force | Linked | The public row | Withdraw link |
| In force, older than 12 months | Last confirmed `<date>` | The public row | Prove again, Withdraw link |
| Challenge issued, not answered | Proof pending | When it was issued and when it expires | Continue |
| The proof was refused | Proof failed | Why, in a sentence | Start again |
| A Plutus script | Waiting for a person at Lido Nation | Why | None |
| Ended by the manager | Withdrawn | The date; "It left the public list; the Record keeps when and why." | None |
| Ended by Lido Nation | Revoked by Lido Nation | The date and the reason | None |

Only "Linked" and "Last confirmed" are public. Withdrawn and revoked links leave the public list at once and stay in the Record with the date and the reason.

## 9. Naming the entity on the governance action page and the proposal page

One small part, the **entity line** (proposed library component): a label, the entity's initials tile or logo, its name as a link to the profile, and its status.

- **Governance action page** (spec 14 section 5.6, "Where it came from"): the line is the first item of the card, labelled **Entity**, with "Tied to this action by its own metadata" (or the public record, or a person at Lido Nation) under it. An action tied to no entity shows nothing: no placeholder, no "Unknown".
- **Proposal page** (spec 09): the line stands under the title, labelled **Submitted by**.

Both are drawn on page `12 Prototype` (`Governance action: entity named`, `Proposal: entity named`) and are **amendments for the owners of specs 14 and 09 to accept**; their own pages were not changed. Spec 14's data contract says today that no proposer is stored (section 11.2): the tie is new data (section 18). **A link never changes the entity named here** (requirement 3).

## 10. A figure that is not published: the stub, beside a true zero and "not attributable"

The stub is **one library component**, used on the entity profile, on the summary cards and boards of spec 09 and on the group pages of spec 15. Drawn side by side on `Reference: proposed library components`.

| What is true | What is shown | Never |
| --- | --- | --- |
| The entity has not published the figure | The label, the outline badge **Not published** with a ring, "Kijani Labs has not published this figure.", and the call to action | A zero; a dash; red; a word that blames |
| The chain shows none | **₳ 0**, "The chain shows none.", "On chain · read `<date>`" | The stub |
| The amount exists but cannot be split | The outline badge **Not attributable** with a dash, and why in one sentence | A zero |
| The entity supplied the figure | The amount, and **"Figure from Kijani Labs · `<date>`"** as its source | "On chain" |

The call to action is addressed to the entity and is always visible (Darlington, 19 November 2026: "show a cta for them to link their wallet for transparency"). On an unclaimed profile it reads "Are you Kijani Labs? Claim this profile to publish it" and opens the claim. On a claimed profile it reads "Link a wallet for transparency" and opens Linked wallets for the manager, the band "You do not manage this profile" for anyone else. On a card there is no room for it: the badge alone. Linking a wallet does not fill the figure by itself and does not make it a chain figure (requirement 12).

## 11. The tabs that need signing in, and the Record

### 11.1 Edit details

Boards `Edit details…`. Two groups, each under its heading with one sentence (decision 8):

| Group | Fields | What saving does |
| --- | --- | --- |
| **Checked before it shows** | Name; Logo (PNG or SVG, at least 256 px, up to 1 MB, with "I have the right to use this logo, and 1694.io may show it."); Website | The profile keeps the old value until a person at Lido Nation approves the new one. The field reads "Waiting for review since `<date>`" |
| **Shows at once** | Description (up to 280 characters, shown as written, never translated); X; GitHub; Cardano Forum | Published on save |

These are the details that tell a reader who the entity is, and a changed name, logo or website is how one organisation would pass for another. States: default; validation errors (a summary and a message under each field); saved, part waiting for review (what shows now and what waits, in words); could not save (nothing changed, the form keeps what was entered). Leaving with unsaved changes uses the dialog of spec 04. **Every change, whichever group, is listed in the Record.**

### 11.2 Linked wallets

Section 8.5. `Linked wallets: none yet` says that linking is optional.

### 11.3 The Record (public)

Board `Entity record`. "What changed on this profile, when, and who changed it. Entries are never removed." A table from 768 px (When, What changed, By) and a block per entry below. **By** is one of: The entity; Lido Nation; Public record. It lists: the profile being built from the public record; the claim approved (not who claimed); each changed detail; each reviewed change approved; each link made, with its method; each link withdrawn, with the reason given; each link revoked, with the reason. `Entity record: nothing changed` is the state of an unclaimed profile.

## 12. States and coverage

Every state is drawn in English at **1280 px light, 375 px light and 1280 px dark**. The main states are also drawn at **768 px light, 375 px dark and 1536 px light**: the directory (default, five, nothing matches), the profile (default, wallet linked, also a group, manager), the Record, the claim form, Edit details, Linked wallets, and three dialogs (choose the action, signed message, cost first). The default of six screens is drawn in German, Swahili, Vietnamese, Japanese and Simplified Chinese at 1280 and 375 px light, with one dark Japanese board each: the directory, the profile, the claim form, Edit details, Linked wallets, and the signed-message dialog. This is the reduced 768 px, dark and language coverage accepted for spec 04. **The translations are unreviewed drafts.**

| Asked for by the ticket | Board |
| --- | --- |
| Loading; could not load; stale data | `Entities: loading`, `… could not load`, `… stale`; `Entity: loading`, `… could not load`, `… stale` |
| No entities; nothing matches | `Entities: no entities`, `Entities: nothing matches` |
| An unknown entity address | `Entity: unknown address` |
| An unclaimed profile; a claim pending | `Entity`; `Entity: claim pending` |
| A claimed profile with no wallet linked | `Entity: claimed, no wallet` |
| A wallet link pending, in force, failed and withdrawn | `Linked wallets` (all seven states in one list); `Link a wallet: …` |
| An address that cannot sign a message | `Link a wallet: an address that cannot sign a message` |
| An entity with no actions on chain yet | `Entity: no governance action yet` |
| An entity that is also a group; also a DRep | `Entity: also a group`; `Entity: also a DRep` |
| A figure stubbed | `Entity` (Distributed), `Entity: no governance action yet`, the reference sheet |
| Visitor, signed-in non-owner and owner | `Entity…`; `Entity: signed in, not the manager`; `Entity: manager`; and `checking`, `could not check` |
| A claim submitted, in review, approved, declined | `Entity: your claim sent / in review / approved / declined`; `Entity: claim pending` for a visitor |
| Five entries and five hundred | `Entities: five entities`; `Entities` |

Not drawn, with the reason: hover and focus of each control (the library's variants apply); the menus of the three directory selects open (the library's Menu; the pattern is drawn in spec 14); the sign-in dialogs (spec 04); the unsaved-changes dialog (spec 04); a link block on the group page (spec 15 owns that page).

## 13. Responsive behaviour, accessibility and localisation

- **Reflow.** Cards go from four columns to one. The profile is one column below 1024 px. Figures stack below 768 px. Dialogs are 560 px wide from 768 px and the screen width less 16 px each side below, with buttons stacked, main action first (spec 04 section 3). A table becomes a block per row below 768 px. A long link breaks at the box; a long name wraps and is never cut on the profile.
- **Headings.** One `h1` a page (the entity's name on its profile and tabs). Sections are `h2`; a panel or link block inside a section is `h3`. A dialog's title is its `h2` and it adds no `h1`.
- **Never colour alone.** Status, link state, the stub, a true zero and "not attributable" each have their own words and their own mark.
- **Keyboard and focus (requirements for the build; Penpot cannot show them).** Document order as section 6.1. A card is one link. Tabs are a tablist with arrow keys from 768 px and a labelled select below. Each dialog moves focus to its title, keeps it inside, and returns it to the control that opened it; a change of state inside an open dialog (waiting, failed, linked) is announced. The challenge text is selectable and has a copy control. Targets are at least 44 px on a phone.
- **External links** carry ↗ and "Leaves 1694.io" in the accessible name, and open in the same tab unless the preference of spec 04 says otherwise.
- **Localisation.** Interface strings come from `frontend/messages/<locale>.json`. **Not translated:** an entity's name, its description, its links, a reviewer's reason, a manager's reason for withdrawing a link, a group's cycle and step names, action and proposal titles, and the challenge text. Dates follow the locale; amounts follow spec 03.
- **Reduced motion:** the waiting marks do not spin.

## 14. Who can do what

Drawn on `Reference: who can do what`. Identity and permissions are decided **on the server from the session**, never from wallet state in the browser, an address or a field in the request. A linked wallet gives no permission.

| Action | Visitor | Signed in | Approved claimant | A person at Lido Nation |
| --- | --- | --- | --- | --- |
| Browse the directory; read profiles and records | Yes | Yes | Yes | Yes |
| Raise a dispute | Yes | Yes | Yes | Not applicable |
| Start a claim | Sign in first | Yes | Not needed | No |
| See the state of a claim | No | Own claim only | Own claim only | Every claim |
| Approve or decline a claim | No | No | No | Yes, with a reason when declined |
| Edit description and social links | No | No | Yes, shows at once | Can remove, with a reason |
| Change name, logo or website | No | No | Yes, shows after review | Reviews each change |
| Get a challenge to link a wallet | No | No | Yes | No |
| Withdraw a wallet link | No | No | Yes, own links | Not applicable |
| Revoke a wallet link | No | No | No | Yes, with a reason |
| Tie a governance action to an entity | No | No | No: can ask, reviewed | Yes |
| Decide a dispute | No | No | No | Yes |

## 15. Decisions

### 15.1 Decided by Darlington (recorded in the ticket; nothing here reopens them)

| Date | Decision |
| --- | --- |
| 19 November 2026 | Entities are any group or person with a real-world identity tied to submitted governance actions. The link is in the footer, not the header. A wallet is linked by an on-chain or message-signing method. A claimed profile has tabs that need authenticating. A figure that is not public is stubbed, with a call to action to link a wallet for transparency |
| 20 November 2026 | An organisation that is both a group and an entity gets two pages. The aggregate figures and the proposals live on the group page; the identity and the claimed details on the entity page; each shows a link block to the other |
| 20 November 2026 | The directory is at `/cardano-funded-entities` (replaced on 2 December 2026, below); the footer label is "Cardano Entities". The mobile menu carries the footer links below the top items, in a different treatment |
| 20 November 2026 | A claim is reviewed by a person; disputes are handled by a person |
| 21 November 2026 | The method: a message signed by the action's deposit return address, a transaction for a script address, the statement "controls the address this action's deposit returns to", **on the twelve conditions** of section 8.1. The 12 months of requirement 11 were accepted the same day (spec 09, decision 43) |
| 2 December 2026 | **The 18 decisions of section 15.2 are accepted.** On the status words: "your status wording are good". On how a claim is tied to the organisation, on what a visitor sees of a claim and a dispute, and on what an edit changes at once: "this is fine", "this is fine", "ok". On the other thirteen: "yes accepted" |
| 2 December 2026 | **The address is `/cardano-treasury-funded-entities`**, for the directory and every page under it: "yes, lets go with cardano-treasury-funded-entities". The address of 20 November redirects to it. The footer label stays "Cardano Entities" |
| 2 December 2026 | The email that confirms a claimant's address is sent from **`hello@1694.io`**. The people at Lido Nation who review are named on **an allow-list** of accounts; nobody else can open a reviewer's screen or call its API |
| 3 December 2026 | The claim email is delivered through **Mailtrap** ("lets use mailtrap"). The allow-list of reviewers holds **stake addresses**; the first two are recorded in [UI Build 13.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/507) |
| 3 December 2026 | **A claimant is not told a review time** ("no review time"). **An entity may have more than one manager** ("yes second manager"): each manager is an account with its own approved claim, and each may do everything section 14 gives the approved claimant |

### 15.2 Taken in this pass at their defaults: accepted by Darlington on 2 December 2026

| # | Question | Default drawn |
| --- | --- | --- |
| 1 | The address of one entity | `/cardano-treasury-funded-entities/<slug>`, with `/record`, `/edit`, `/wallets`, `/claim`, `/dispute` under it. The slug never changes with the name |
| 2 | The kinds of entity | Organisation, Company, Open-source project, DAO, Member-based organisation, Community group, Person. Shown in words; one filter |
| 3 | The directory | 24 to a page; name A to Z only, no sort by money; search names only; filters for kind and for claimed or not; the line "Being listed is not an endorsement, and the list is not complete." |
| 4 | The words of the status | Not claimed / Claimed / Claimed · wallet linked. "Verified" is used nowhere, though the ticket's list of states says "verified wallet" |
| 5 | How a claim is tied to the organisation | An email address at its own domain, and a claim code it publishes on its own site or official account; a person reads both. An entity with no domain explains in the note. No time is promised |
| 6 | What a visitor sees of a claim | While it is pending: one neutral line, nothing of the claimant. When it is declined: nothing |
| 7 | Disputes | Not shown on the profile; no sign-in needed; an email address is. The result appears in the Record |
| 8 | What an edit changes at once | Description and social links at once. Name, logo and website after review, the old value staying until then |
| 9 | The Record | A public tab. Entries are never removed. It names "The entity", "Lido Nation" or "Public record", never a person |
| 10 | The language of the challenge | English in every locale, compared byte for byte; the page explains it in the reader's language |
| 11 | The metadata of the transaction | Label `1694`; the action as transaction hash and index, because the `gov_action1…` id does not fit one metadata string |
| 12 | The names of a link's states | Linked, Last confirmed, Proof pending, Proof failed, Waiting for a person at Lido Nation, Withdrawn, Revoked by Lido Nation. Only the first two are public |
| 13 | The stub's call to action | "Are you X? Claim this profile to publish it" on an unclaimed profile; "Link a wallet for transparency" on a claimed one; visible to everyone; the badge alone on a card |
| 14 | An action the public record does not tie to the entity | The manager may ask ("An action that is not listed"); a person decides before anything is published |
| 15 | Withdrawing a link | The manager gives a reason, which the Record shows |
| 16 | The entity on the governance action page and the proposal page | The entity line of section 9: in "Where it came from", and under the proposal's title. Nothing where no entity is tied |
| 17 | The order on a phone | Identity first, then actions, proposals, funds, linked wallets |
| 18 | An entity with no logo, or none it may show | A tile with its initials. A logo uploaded by the manager needs the rights statement and a review |

### 15.3 Open

- **The reviewer's screens** (claims, disputes, changes waiting, Plutus scripts, revoking a link, tying an action to an entity) are drawn in [spec 18](18-review.md) (UI/UX 24, [#494](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/494)), waiting for Darlington's review. Who may use them is decided: an allow-list (section 15.1).
- ~~**"Deep enough not to be rolled back"**~~ Settled 6 December 2026: 432 successor blocks on Preview (section 8.4); mainnet is set before the route is offered there.
- **A merge of two entities** (the same organisation listed twice): proposed in [spec 18 section 6.1](18-review.md#61-merging-two-entries), for Darlington's decision.
- **How a second manager is added.** That there may be one is decided (section 15.1). Where a second person starts their claim, what the first manager is told, and how a manager leaves or is removed are drawn in [spec 18 section 7](18-review.md#7-more-than-one-manager-the-public-side), for Darlington's decision.
- **#490** (naming the donor of a treasury donation) reuses section 8; it should start from this spec once the defaults above are settled.

## 16. Library components

Proposed by #364 and drawn on `Reference: proposed library components`; **added to page `11 Library` on 6 December 2026 by [#522](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/522)** (revision 3375). Each component has a `Light / …` and a `Dark / …` variant set, below the existing sets of page 11. The mains were made from the parts as drawn on page 28 (English, 1280 px where it exists), so linking changed no paint. Page 28 is the only page whose copies were linked; page 12 stays plain shapes like every board of that page, and the boards of specs 09 and 15 were not touched (below).

| Component | Variants (each light and dark) | Linked on page 28 | Left as shapes on page 28, and why |
| --- | --- | ---: | --- |
| **Entity status** | `status`: not claimed; claimed; claimed, wallet linked | 138 | None. The 522 statuses inside directory cards are part of the Entity card |
| **Entity card** | `content` figure / stubbed / group / loading, `status`, `logo` initials / image: 7 variants (figure × three statuses, stubbed × not claimed and claimed, group with an image logo, loading) | 465 | 52 cards of AlphaGrowth and Amaru: their logos are vectors, which a copy cannot carry as an override; they need a logo slot. 20 group cards with an image logo whose layers differ from the variant |
| **Stub** | `content` sentence and call to action / badge and link / badge only, `action` claim / link a wallet / none: 4 variants | 51 | 2: the claim on the sheet is drawn as a Link, while the profiles draw the same call to action as text (finding 11). The badge-only stub of a card is part of the Entity card |
| **Linked wallet** | `view` manager: the seven states of section 15.2 #12; `view` public: linked, last confirmed (shared address): 9 variants | 125 | 60 public rows on the profiles: they are drawn as rows inside one card, not as cards, so they are not copies of this part |
| **Entity line** | `label` Entity / Submitted by, `basis` with / without: 4 variants | 0 | Drawn only on page 12 (plain shapes there) |
| **Link block** | `to` group page / DRep profile | 9 | None |

**The Stub and spec 09's stub.** Spec 09's stub (`Not published` with "Link the organisation’s wallet") is the variant `badge and link`. Its copies on pages 18, 19 and 12 (about 350, including translations) were **not replaced** in #522: replacing them changes spec 09's wording on its own boards, and that is waiting for Darlington's decision (section 20.3). The three on this page's sheet are linked.

Existing library parts used unchanged: Header, Footer, Breadcrumbs, Button, Badge, Link, Search field, Select button, Tabs, Pagination, Alert, Network label, Icon button, Metadata field, State panel. For Header and Metadata field #522 added the variants page 28 needed (section 20.1).

## 17. Prototype

On page `12 Prototype`, 29 boards at 1280 px light, added to the right of the last board; nothing on the page was changed except the hotspots listed here.

- **From the footer:** a hotspot on "Cardano Entities" in the footer of every board of page 12 that has one, to `Entities`.
- **From the governance action page:** the new board `Governance action: entity named` (the designed page of spec 14 with the entity line of section 9); its entity line leads to the profile.
- **From the proposal page:** the new board `Proposal: entity named`; its entity line leads to the profile.
- **Journeys:** directory → profile → Record; profile → claim → review → sent → the claimant's profile; the manager's profile → Edit details → saved; → Linked wallets → choose the action → signed message → waiting → linked (or cancelled, or offline signing) and → cost first → what to include → transaction found → linked; withdraw a link; raise a dispute.

Page `28 Entities` carries the same links between its own boards at 1280 px light, 375 px light and 1280 px dark, and five flows: find an entity and read its profile; claim a profile; manage a claimed profile and link a wallet; link a wallet with a transaction; raise a dispute.

**#364 declared the links and checked that they resolve; it did not execute them.** **#522 clicked them in Penpot's viewer** (`/#/view`, headless Chromium, 6 December 2026, file unchanged in links since 3374; the viewer listed all 294 boards of page 28):

| Run | Saved evidence | Clicks | Result |
| --- | --- | ---: | --- |
| Flows "find an entity and read its profile" and "claim a profile", every hotspot of each board on the way, 1280 px light | [Files ebb885ab](https://qm.2lovelaces.io/files?file=ebb885abb86e423e88610b4ef764a530): log and a screenshot per step | 60 | **60 open the board the hotspot names**; 60 returns pass |
| Flow "manage a claimed profile and link a wallet", 1280 px light | [Files e8d90500](https://qm.2lovelaces.io/files?file=e8d905004848426baec511f5cda6bfbe) | 30 | **30 pass**; 30 returns pass |
| The journeys above at 1280 px light, 375 px light and 1280 px dark, including the transaction route, withdraw and dispute | None: the run's computer was lost before it saved; result read from its live log | 99 | 99 pass (not retained) |
| Every hotspot of the 1280 px dark Edit details, Record and directory states | None: stopped before it saved; live log | 65 | 65 pass (not retained) |

**Not executed:** the flows "link a wallet with a transaction" and "raise a dispute" as their own saved runs (their steps passed only in the unsaved journey run); page 12's journeys (the entity line of the governance action and proposal pages, and the footer entry points); the language boards. No click failed.

## 18. Data contract

Nothing below exists unless the last column says so. "New" means new work for a build ticket.

| Data | Used by | Today |
| --- | --- | --- |
| Entity: id, slug, name, kind, description, logo, links; **for each detail its source (public record or entity) and date** | Directory, profile | **New.** No model |
| Tie between an entity and a governance action: the basis (the action's metadata, the public record, a person) and the date | Profile; entity line; the choice of action when linking | **New** |
| Tie between an entity and an off-chain proposal | Profile; entity line | **New**; the proposals themselves are spec 09's data |
| Governance action: title, type, status, dates, id | Action card | Available (`Proposal` entity; the build tickets of #361) |
| **Deposit return stake address** of an action | Linking; the public row | **Available** ([`proposal.entity.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/entities/governance/proposal.entity.ts#L45-49)) |
| How many other actions return to the same address | "Also the return address of n other governance actions" | Derivable from the stored return addresses; no endpoint |
| Whether the return credential is a key, a native script or a Plutus script; whether the reward account is registered; its balance | The method offered; the cost | **New** chain read |
| The recipient address of a withdrawal; the submitting key | Nothing in this design | Not stored, and **not needed**: only the return address is used |
| Awarded, distributed, returned, milestones, per entity, each with source and date | Funds; the card's figure | **New** as an entity's total; the per-proposal figures are spec 09's |
| A figure the entity supplies, with its date | Funds | **New**. Stored and shown as the entity's own |
| Claim: account, name, role, email and whether it was confirmed, claim code, link, note, state, reviewer's reason, dates | Claim; bands | **New**. Private to the claimant and the reviewer |
| Dispute: about, text, contact, state | Dispute | **New**. Private |
| Change waiting for review: field, old and new value, dates | Edit details | **New** |
| Wallet link: entity, action, stake address, method, **challenge (text, nonce, issued, expires, session)**, proved date, state, why it ended, transaction hash | Linked wallets; profile | **New** |
| Verifying a CIP-8 signature against a stake credential | Linking | The verifier of sign-in exists ([`auth.service.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/auth/auth.service.ts#L105-180)); the challenge, the nonce store and the checks of requirement 5 are **new** |
| Watching the chain for a transaction with the challenge's metadata, and checking what authorised it | Script route | **New** |
| The record of changes | Record | **New** |
| Entity ↔ group and entity ↔ DRep | Link blocks | **New** |
| Interface strings in six languages | Everything | **New** keys; the drafts on the boards are unreviewed |

To settle with whoever owns the backend before ticketing: that every row is available now, covered by an existing build ticket, or listed as new work.

## 19. Acceptance criteria for implementation

1. A link's row and accessible name contain the statement, the method and the date, and "This does not show who wrote or submitted the action." The words "verified", "owner", "submitter" and "author" appear nowhere in a link, a status or a card.
2. An address that is the return address of other actions shows the count; one used once shows no such line.
3. A signed-in person with a valid proof and no approved claim sees no owner tab and no link. A valid proof for an action tied to another entity publishes nothing until a person approves it, and the entity named on that action's page is the same before and after.
4. The challenge, as the wallet shows it, has the site, the network, the entity, the action, the stake address, the nonce, both times and "Sign this only on 1694.io."
5. Changing any one of them, the address or the key refuses the proof; so does the same proof sent twice, after expiry, from another session, or for another entity or action; so does a valid sign-in signature of the same stake key.
6. From a key address no path opens a transaction request. "An address that cannot sign a message" offers offline signing and no transaction.
7. The script route states the cost before the challenge is issued and shows what the transaction must include. A transaction with the right metadata that the credential did not have to authorise is refused; so is one older than the challenge, past its expiry or not yet deep enough. A Plutus return credential ends at "A person at Lido Nation will review this" and publishes no link.
8. Withdrawing a link as the manager and revoking one as staff each remove it from the public list at once and add an entry to the Record with the date and the reason. A link 12 months old reads "Last confirmed" with its date.
9. A figure entered by an entity renders with the entity as its source, never as "On chain", with or without a linked wallet.
10. A claim renders as sent, in review, approved and declined with its reason; nothing a claimant entered shows as the entity's own before approval; a declined claim leaves no trace for a visitor.
11. Unclaimed, claim pending, claimed with no wallet, and claimed with a linked wallet each read correctly with colour removed.
12. Owner tabs and actions are absent, not disabled, while the check is loading or has failed; `/edit` and `/wallets` never render a form for anyone but the approved claimant, whatever the browser sends.
13. The stub, a true 0 and "Not attributable" can be told apart with colour removed, on the profile, on a spec 09 summary card and on a group page.
14. An organisation that is both a group and an entity has two pages that link to each other; the funding process, cycles, mandate actions, proposals and the four aggregate figures appear only on the group page; the identity, claimed details and its own governance actions only on the entity page.
15. Name, logo and website changes do not show until approved; description and social links show on save; each appears in the Record.
16. The directory reads well with 5 and with 512 entries, at 375 and 1280 px, in both themes; the longest labels in German and Japanese do not clip.
17. A name, a logo or an ADA Handle cannot be used anywhere in place of a proof or as evidence for a claim.

## 20. Evidence and open limitations

### 20.1 Penpot source

File `1694.io 2.0`, id `567e025f-9099-812e-8008-f346ae1e37b3`.

**Page `28 Entities`**, id `335512cc-77ed-555d-8c1f-ce5af55d20e7`, new. Written on 2 December 2026 at revisions 3241 to **3279** by a writer that only adds: one add-page, then 294 boards with 44,673 objects, then five flows. The write was interrupted once, at 3258, and resumed (a board already on the page is left). No existing page, board, component or style was changed.

| Group | Families | Boards |
| --- | --- | --- |
| The directory (`Entities…`) | 8: `Entities` (17), `Entities: five entities` (6), `Entities: loading` (3), `Entities: could not load` (3), `Entities: stale` (3), `Entities: no entities` (3), `Entities: nothing matches` (6), `Entities: filtered` (3) | 44 |
| The profile (`Entity…`) | 22: `Entity` (17), `Entity: claim pending` (3), `Entity: claimed, no wallet` (3), `Entity: claimed, wallet linked` (6), `Entity: also a group` (6), `Entity: also a DRep` (3), `Entity: no governance action yet` (3), `Entity: loading` (3), `Entity: could not load` (3), `Entity: stale` (3), `Entity: unknown address` (3), `Entity: signed in, checking` (3), `Entity: signed in, not the manager` (3), `Entity: manager` (6), `Entity: could not check who manages it` (3), `Entity: your claim sent` (3), `Entity: your claim in review` (3), `Entity: your claim approved` (3), `Entity: your claim declined` (3), `Entity: long content` (3), `Entity record` (6), `Entity record: nothing changed` (3) | 92 |
| Claim and dispute | 8: `Claim: sign in first` (3), `Claim a profile` (17), `Claim: validation errors` (3), `Claim: review and send` (3), `Claim: sent` (3), `Claim: could not send` (3), `Dispute` (3), `Dispute: sent` (3) | 38 |
| Owner tabs (`Edit details…`, `Linked wallets…`) | 6: `Edit details` (17), `Edit details: validation errors` (3), `Edit details: saved, part waiting for review` (3), `Edit details: could not save` (3), `Linked wallets` (17), `Linked wallets: none yet` (3) | 46 |
| Linking a wallet (`Link a wallet…`, `Withdraw a link`) | 15: `Link a wallet: choose the action` (6), `Link a wallet: signed message` (17), `Link a wallet: waiting for wallet` (3), `Link a wallet: linked` (3), `Link a wallet: cancelled in the wallet` (3), `Link a wallet: failed, another address signed` (3), `Link a wallet: challenge expired` (3), `Link a wallet: an address that cannot sign a message` (3), `Link a wallet: script address, cost first` (6), `Link a wallet: script address, what to include` (3), `Link a wallet: transaction found` (3), `Link a wallet: linked by transaction` (3), `Link a wallet: transaction refused` (3), `Link a wallet: Plutus script, review by a person` (3), `Withdraw a link` (3) | 65 |
| Reference sheets | 3: `Reference: how entities relate` (3), `Reference: who can do what` (3), `Reference: proposed library components` (3) | 9 |
| **Total** | 62 | **294** |

Sizes and themes: section 12. Links between the boards of the page: 575, at 1280 px light, 375 px light and 1280 px dark; none leaves the page.

**Page `12 Prototype`**, revisions 3280 to **3286**. The placeholder `Entities (to design)` was deleted and added again under the same id (`c05d0f2a-d0e6-57d4-88f6-d8db82aea5b5`), at the same place and the same position in the layer order, with the designed directory as its contents, so the 49 links that led to the placeholder open the directory. 28 boards were added to the right of the last board. The header links of the board `Analytics` were copied onto the 17 new boards that are pages. 82 hotspots were added over the footer link "Cardano Entities" on boards that had the link and no hotspot. Three flows were set. Nothing else on the page was changed.

**Not changed by #364:** the placeholders `Entities (to design)` on pages `18 Budget proposals` and `19 Budget proposals: languages`. #522 replaced them (below).

**Library, as #364 left it** (superseded by #522 below). 3,561 component copies on page 28: **3,279 are linked** to a component that exists in the live library (the library read at 3131 and checked equal at 3240); **282 are left as plain shapes** because the library has no such variant: Header with no current navigation item, 220 (the library's Header always marks one item; an entity page marks none); Metadata field on the dark theme, 59; Metadata field as a text area in error, 2; a full-width text Button, 1. 0 colour or text style links are missing. The 220 Footer copies are linked to the variants that survived #406. The 29 prototype boards are plain copies, as every board of page 12.

Generator: `ent.py` with `ent_copy.py` (wording) and `ent_tr.json` (draft translations), executed last from the file's generator; it reuses the shell, the ownership band (`pband`), the tabs, the profile editor's fields and actions, the modal layout of page 13, the badges and tally labels of pages 16 and 25, the group logos and the stub of page 18. Sources, writers and reports in Files: [generator and writers](https://qm.2lovelaces.io/files?file=ee9a2d5b45064fe0924bedfad78e5329); the built page [as written](https://qm.2lovelaces.io/files?file=34db380aced64917901da548389481e1); read-back reports of page 28 ([81c54ea9](https://qm.2lovelaces.io/files?file=81c54ea966ee49a3a8ad0a67f2331dd0)) and of page 12 ([e45afd5f](https://qm.2lovelaces.io/files?file=e45afd5f76744992b0c5b9dd40a142c9)); [native renders](https://qm.2lovelaces.io/files?file=62d0bc11685047b789feff97a25ddaf2) of the 294 boards and of five prototype boards, with the text measurements.

#### #522, 6 December 2026: library parts, links, address and placeholders

Written at revisions **3361 to 3394** from a read of revision 3360 (main file) by guarded writers: before each write the revision and the pointers of the pages it touches were compared with the read; each batch was sent once with Penpot's validation on; after each write every other page pointer was compared and the touched pages were read back against the planned objects. Writers, plans and reports: [Files fc9bc363](https://qm.2lovelaces.io/files?file=fc9bc36383a0440fb64d2d319960bf70); the read of 3360: [Files 3ed40bb1](https://qm.2lovelaces.io/files?file=3ed40bb1926744d283bb939292793bd5). Native renders at 3393–3394 with the text measurements: [Files eb179469](https://qm.2lovelaces.io/files?file=eb17946960fb4cfea9f6fde43218fb6c). The shared library file (`ab3a8046-4d50-817c-8009-01b72e8ab66c`) was read and not written: page 28 links only to page 11 of the main file.

| Revisions | Page | What changed |
| --- | --- | --- |
| 3361 | `11 Library` | 10 variants added: Header with no current item (desktop signed in, light and dark; wide signed out and signed in, light) and Metadata field (dark: empty, with help, with a value in error, text area with help, text area in error; light: text area in error). Three Header variants labelled `current=none` that underline Home relabelled `current=home` (no visual change). The dark Metadata field set gains the property `layout` (its two variants are `a`) |
| 3362 to 3365 | `28 Entities` | The 282 plain copies linked: **194 to variants that already existed** (the #364 matcher missed them on a variant label) and **88 to the 10 new ones**. The "full-width text Button" is pixel-identical to Button `secondary, full` and is linked to it. Only component and shape references and override flags changed; no paint. On `Reference: how entities relate` (1280 light and dark) the address reads **`/cardano-treasury-funded-entities/<slug>`** |
| 3366 | `11 Library` | Repair: the relabel of 3361 had left five components outside their variant sets (below) |
| 3367 to 3369 | `18 Budget proposals` | The six placeholders `Entities (to design)` are the designed directory (`Entities — 1280/375/768 — light/dark`). Each keeps its id and its layer position, so the **421 links** of the page that led to the placeholders open the directory. The boards moved right of the page (x 9,260 on), at the same height, because the directory is taller than the placeholder and would cover the next row. The 768 px dark board, not drawn on page 28, was converted from the 768 px light board (colour styles to their dark pair; library copies to their dark variant; the dark Amaru and Intersect logos). The 72 card hotspots lead to profiles that are not on this page and were left out; 17 footer hotspots of the placeholders were carried onto the same footer links; 5 "Back to off-chain proposals" hotspots have no counterpart on the designed page |
| 3370 to 3374 | `19 Budget proposals: languages` | The ten placeholders are the translated directory (`Entities — 1280/375 — light — de/sw/vi/ja/zh`), same ids, same layer positions, moved right of the page |
| 3375 | `11 Library` | The six components of section 16: 58 variants in 12 variant sets |
| 3376 to 3393 | `28 Entities` | 788 parts wrapped in a frame at the place and layer position of their first shape, and linked: Entity card 465, Entity status 138, Linked wallet 125, Stub 51, Link block 9. Repair at 3386 to 3393 (below) |
| 3394 | `18 Budget proposals` | The pagination of the converted 768 px dark board: the current page and page 2 take the paint of the 1280 px dark board |

**Two writer faults, both repaired; do not restore revisions 3361 to 3365 or 3376 to 3392.** (1) `mod-component` with new variant properties but no `variantId` removes the component from its variant set: the three relabelled Header variants and the two dark Metadata field variants were outside their sets from 3361 to 3365; 3366 restored them. (2) `mov-objects` sent through the JSON API is accepted and silently ignored (the shape ids arrive as strings): from 3376 to 3385 the 788 frames were empty copies and their parts sat on the boards with shape references; 3386 to 3393 moved the parts by assigning their parent. The read-back at 3393 equals the plan for all 45,461 objects of page 28 except Penpot's own normalisation of identity transforms.

**Library after #522.** Page 28: 3,681 top-level component copies, **0 plain copies of a part the library has**, 0 missing colour or text style links, no shape reference outside a copy. Left as shapes, with the reason in section 16: 72 entity cards, 2 stubs, 60 public wallet rows.

### 20.2 Checks

| Layer | Check | Result |
| --- | --- | --- |
| Structural | Containment, minimum size, overlap of controls and contrast on the build, with the lido-design geometry audit | **113,192 checks, 0 failed** (containment 39,319; minimum size 39,319; non-overlap 8,913; contrast 25,641), on page 28 and the 29 boards of page 12. The first run failed 18 containment checks; all were fixed before the write (findings 1 to 3 below) |
| Structural | Every text against its box with the real font files | 24,051 of 24,051 texts fit. The first run flagged 2 (finding 4) |
| Structural | Component, colour and text style references against the live library; links stay on the page | 3,279 copies linked, 282 left as plain shapes (above); 0 missing styles; 575 links on page 28, 0 to another page or to a board that is not there |
| Structural | Read-back of page 28 against the build, at 3279 | 44,673 of 44,673 objects present, none extra, none differing in type, name, parent, box, fills, component and shape links or text; the order of the boards as built; the library unchanged; no other page changed |
| Structural | Read-back of page 12, at 3286 | The 29,748 objects that were there and are not part of the placeholder: 0 changed or missing. 3,640 objects added, none missing. The placeholder's id kept, same place, same layer position, none of its old contents left. 153 links lead to `Entities`; 0 links on the page lead to a board that is not there; no other page changed |
| Visual | Rendered by Penpot's own renderer (`render.html`, headless Chromium) | **294 of 294** boards of page 28 and 5 of the 29 prototype boards, at revision 3286 |
| Visual | Text blocks measured in the native render against their boxes | 22,230 text blocks on page 28 measured: **0** taller or wider than its box by more than 1.5 px. On the five prototype boards 759 blocks: 1, the title of the proposal page (2 px taller; that title is drawn by spec 09’s generator, not by this pass) |
| Visual | Boards looked at by the designer of this pass | In the native render: the manager's profile at 1280 px, Edit details at 375 px, and "Where it came from" on the governance action page that names the entity. In the generator's own preview (the same geometry, not Penpot's renderer): the directory at 1280 and 1536 px; the profile unclaimed, with a wallet linked (1280 and 375 px), as a manager in dark, also a group at 768 px, with long content, and in Japanese at 375 px; the claim form; Linked wallets at 1280 px and in German at 375 px; the dialogs for the signed message (1280 px, and German at 375 px), the choice of action and what a transaction must include (375 px); the three reference sheets; the proposal page that names the entity |
| Prototype | Links and flows | Declared and resolved in the file: 575 on page 28, 284 on the new boards of page 12, 82 footer links added. **Not executed** in Penpot's viewer in this pass |
| Prototype (#522) | Clicked in Penpot's viewer | 90 clicks with saved evidence on three of the five flows of page 28 at 1280 px light, 90 of 90 open the named board; 164 more clicks pass in runs whose evidence was lost. Section 17 lists what was not executed |
| Structural (#522) | Read-back of every write, 3361 to 3394 | Page 28 at 3393: all 45,461 objects equal the plan (component and shape references, override flags, parents, layer order, paint, text), apart from Penpot's normalisation of identity transforms. Page 11: the 865 added objects (133 at 3361, 732 at 3375) equal the plan apart from float32 path coordinates and identity transforms; no existing page-11 object changed except the three relabelled Header mains (variant name), the two dark Metadata field mains (variant name) and the four grown variant containers. Pages 18 and 19: 9,040 added objects equal the plan; 0 dangling links; the 421 links into the old placeholders resolve. No other page pointer changed in any write; no existing component, colour or text style changed except the five records named in section 20.1 |
| Structural (#522) | Library references on pages 28, 18, 19 | 0 frames named like a library part that are not copies of it on page 28; 0 missing colour or text style links on pages 11, 18, 19 and 28; 0 shape references outside a copy |
| Visual (#522) | Penpot's renderer (`render.html`, headless Chromium), with every rendered text block measured against its box | At 3393–3394: the 16 directory boards of pages 18 and 19 (4,768 text blocks, **0** over their box by more than 1.5 px), the 10 Header and Metadata field variants and the 58 new variants of page 11 (347 text blocks, 0 over), and the 294 boards of page 28 (294 of 294 rendered). Page 28's text is drawn from stored glyph positions, so the measurement does not apply there; its paint is unchanged by #522 (read-back), and its renders were looked at, not compared pixel by pixel: the renders of 2 December come from an older Penpot and differ on every board, so they cannot serve as a baseline |

**Findings of the rendered critique, all fixed before the write:**

1. On a phone the breadcrumb of the claim and dispute pages ran 32 to 92 px past the right edge in every language. It now shows the entity and the page; the full trail is from 768 px.
2. In German at 375 px the two buttons of a linked wallet ("Erneut nachweisen", "Verknüpfung zurückziehen") ran past the card. Buttons that do not fit stack.
3. In German at 375 px the link "My wallet cannot sign with the stake key" ran past the dialog. A link that does not fit one line wraps.
4. On the sheet `Reference: how entities relate` the longest address was 13 px wider than its column. The column is wider.
5. Edit details carried a badge above every field ("Checked before it shows" seven times over). The fields are now two groups under two headings, each with one sentence.
6. The profile of an organisation that is also a group showed the link block to the group page twice. Once.
7. The manager's head said "3 wallets linked" above a list with two links in force. The count is the links in force.
8. The first prototype of the governance action page named the invented Kijani Labs as the entity behind a real action (Intersect's Midgard withdrawal). It now uses a sample action; no real action on any board is tied to an invented entity.
9. The Intersect board showed two real actions with invented ids and dates. It shows their real titles and ids from the research dataset, with no date, and its note says what is an illustration.

**Findings of #522's rendered critique:**

10. The 768 px dark directory converted for page 18 showed the pagination with page 2 drawn as the current page in the dark theme (its number invisible) and page 1's number unreadable on the highlight: the light board's overrides kept the fills but not the text colours. Fixed at 3394 from the 1280 px dark board, rendered again.
11. The claim call to action of the stub is drawn two ways: as a Link on the sheet `Reference: proposed library components`, and as plain link-coloured text with no underline or arrow on the 35 profile boards. The library takes the profile drawing (variant `claim`); the two stubs on the sheet are left as shapes. One drawing has to be chosen; the Link is the library's pattern for an action that opens a page.

**Open, minor:**

- A link too long for one line is broken by hand and drawn in the text colour, not the link colour (`Entity: long content`).
- On the language boards the statuses of the sample proposals ("Funded", "Not funded") stay in English. A group's own step names are not translated (spec 09), but these two are interface words and need keys.
- The page title in the German draft reads "Cardano-Entitäten" and the footer in the file reads "Cardano-Organisationen". One term per language has to be chosen in `frontend/messages`.

### 20.3 Not checked, and open

- The 18 decisions of section 15.2 were accepted on 2 December 2026 from the review page and its renders. No independent design review. The address of 20 November on the sheet `Reference: how entities relate` was corrected by [UI Build 13.27] (#522) at 3365.
- The prototype was clicked in Penpot's viewer by #522 only in part (section 17): two of the five flows of page 28 and the journeys of page 12 have no saved run. Keyboard order, focus and announcements cannot be shown in Penpot and are requirements for the build (section 13).
- Contrast was checked on the flat colour pairs the audit declares; this is not a statement of WCAG 2.2 AA conformance.
- **Every translation is an unreviewed machine draft.** The languages were rendered to test length and line height, not wording.
- The facts of section 2 are the ticket's and were not read again; the data contract (section 18) has not been agreed with whoever owns the backend.
- Not verified, as spec 09 section 10.1 already records: signing a message with the stake key in each wallet and on hardware wallets; a ₳ 0 withdrawal or a certificate carrying the metadata of section 8.4 on any network. The build proves the second on Preview before the script route ships.
- The reviewer's screens are drawn in spec 18 (section 15.3). The placeholders on pages 18 and 19 were replaced by #522; their boards carry no link to a profile, because the profiles are on page 28.
- **Waiting for Darlington (#522):** whether the Stub replaces spec 09's stub on pages 18, 19 and 12 (about 350 copies, with translations): it changes spec 09's wording on boards that spec owns. The Stub's `badge and link` variant is that stub as drawn.
- Not linked, with the reason in section 16: 52 entity cards with a vector logo (they need a logo slot in the Entity card), 20 group cards whose layers differ, the 2 stubs of finding 11, the 60 public wallet rows of the profiles. The Entity line has no copy on page 28.
- The 768 px dark directory of page 18 is converted, not drawn by the generator; it was rendered and looked at (finding 10).
- Penpot's native validator was not run on the file; the writes ran with the server's validation on, which is not the editor's validation.
- The counts for the four real groups are from the research dataset of 19 November 2026.
