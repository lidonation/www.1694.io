# 18 — Review: the screens a person at Lido Nation uses to decide claims, disputes, changes, Plutus scripts, ties and wallet links

Design specification for [#494](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/494) (UI/UX 24). **Design only:** this document does not implement or validate the application. No route, model, endpoint or integration described here exists yet.

| | |
| --- | --- |
| Status | Draft for Darlington's review. The boards are drawn, rendered and checked as section 14 records. The defaults of section 12 wait for his answer |
| Target | Branch from and merge into **`release/2.0.0`** |
| Depends on | [17 — Entities](17-entities.md) (claims, section 7; disputes, section 7.4; wallet links, section 8; Edit details and the Record, section 11; who can do what, section 14; decisions, section 15), [04 — wallet and ownership](04-wallet-and-ownership.md) (the account menu, the ownership band), the not-found page of Penpot file `1694.io — 10 System pages (optimized)` |
| Decisions it builds on | Darlington, 2 December 2026: reviewers are an **allow-list** of accounts; nobody else can open a reviewer's screen or call its API. 3 December 2026: the allow-list holds **stake addresses** (the first two are in [UI Build 13.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/507)); **a claimant is not told a review time**; **an entity may have more than one manager**, each an account with its own approved claim |
| Design source | Penpot file **`1694.io — 32 Review (optimized)`** (`a8717060-910c-81f7-8009-0d5b3a60d0ec`), page **`32 Review`** (`11b3c7dd-9128-5de1-8e08-2811f790f6b2`), bound to the shared library `1694.io — Shared design library (optimized clean)`. 280 boards in 71 families, revision 54. Nothing in `1694.io 2.0` was changed |

**Sample data.** Every entity, person, address, claim, dispute, action, script and date on the boards is invented for the design (Kijani Labs, Open Ledger Tools, Amina Otieno…), as on page 28. Each board carries a design note saying so.

## 1. Scope

In scope: how a reviewer reaches the queues; what an account that is not on the list sees; the five queues (Claims, Disputes, Changes waiting, Plutus scripts, Ties) and the Entities look-up (wallet links in force, managers, merging two entries); for each decision, the exact entry it adds to the public Record and the exact words the claimant, manager or person who raised a dispute then sees; and, on the public side, a second manager: where they start a claim on a profile that is already claimed, what the first manager is told, how a manager leaves or is removed.

Out of scope: the claimant's and manager's own screens already drawn in spec 17 (only the boards of section 7 below are added), email templates (the words are given; layout is [#495](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/495)'s), how the allow-list is administered (a configuration list of stake addresses, [UI Build 13.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/507)), and translation: **the reviewer's screens are English only** (decision 12.13). The public boards of section 7 follow the languages of spec 17 when built.

## 2. What exists today

- **There is no staff role.** A session knows only a stake key ([`JwtStrategy.validate()`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/c51b0f6182a0dedcb585b63f31883b6e15e06f10/backend/src/auth/strategies/jwt.strategy.ts#L31-54)). Whether an account is a reviewer is therefore decided on the server by comparing the session's stake address with the allow-list, on every request.
- Nothing of claiming, reviewing or the Record exists in the code: spec 17 section 2.

## 3. Reaching the queues, and who may

| Who | What they see |
| --- | --- |
| A signed-in account on the allow-list | The account (wallet) menu gains one item, **Review**, with the number waiting ("9 waiting") and the line "Only accounts on the reviewers' list see this." It opens `/review` (board `Account menu: reviewer`) |
| A signed-in account not on the list, or anyone signed out | **The site's own not-found page** at every `/review…` address (board `Review: not on the list`: "Error 404", "Page not found", "There is no page at this address:", the address, "Go to home"). The review API answers **404**, not 403, so nothing shows the area exists |

The queues are **not** in the header, its menus or the footer (checked: section 14, R5). There is no link from the public profile to the reviewer's page.

| Address | Page | Browser title |
| --- | --- | --- |
| `/review` | Redirects to the first queue with something waiting, else Claims | |
| `/review/claims`, `/review/disputes`, `/review/changes`, `/review/plutus`, `/review/ties` | A queue | `<Queue> · Review · 1694.io` |
| `/review/claims/<id>` (and the same under each queue) | One item | `<Item title> · Review · 1694.io` |
| `/review/entities`, `/review/entities/<slug>`, `/review/entities/<slug>/merge` | The look-up, one entity, merging | `Entities · Review · 1694.io` … |

Breadcrumbs: Home / Review / `<Queue>` (/ `<item>`). On a phone the first crumb is dropped, as on page 28.

## 4. Layout

- **From 1024 px:** a column of 240 px on the left lists the queues under "Waiting for you", each with its count (Badge, info when selected), and "Look up" › Entities under a rule. The selected queue has the raised surface and a 3 px bar in `action.primary`. The queue fills the rest: its name (h2), one sentence on what to check, then a table, oldest first.
- **Below 1024 px:** the column becomes a Select button with the queue's name and count; it opens a sheet listing the six (board `Review: choose a queue`, 375 px only). The table becomes one card per item, each label above its value.
- **One item** (claim, dispute, change, script, tie): what the reviewer reads on the left (sections with the ledger accent, 720 px), the **decision panel** on the right (the rest, 432 px at 1280). On a phone the panel comes last and "Go to your decision" under the title jumps to it.
- **The decision panel** always holds, in this order: an error alert if the last save failed or a reason is missing; the state badge; the choices (radio); the reason field when one is needed; **What this writes** (a sunken box: "In the public Record" with the exact entry, then "`<Who>` is told" with the exact words); Save decision and Cancel. After saving, the page shows a success alert at the top and the panel becomes the record of the decision, read only, with a link to the next item.
- Dialogs (revoke a link, remove a manager, merge, stop managing) are 560 px modals over a 50 % scrim from 1024 px and full width less 16 px on a phone, with the same "What this writes" box.

Parts used, all from the shared library: Header, Footer, Breadcrumbs, Button (primary, secondary, text), Badge (info, success, warning, neutral), Alert (danger, success, warning), Metadata field (input and text area, with the error state), Link, Select button, Search field, Icon button. Radio, checkbox, cards, rules and the sunken box are drawn with the library's colours and text styles (as page 28 draws them). **No new library component is needed**; "What this writes" and the decision panel are proposed as compositions for the build (section 11).

## 5. The queues

Every queue is drawn in eight states (seven for its list and item, plus the empty reason): the list, **loading** (skeleton rows), **nothing waiting** (a state panel saying where items come from), **could not load** (danger alert, "Nothing was changed.", Try again), **one item open**, **no reason given**, **decided**, and **could not save** ("Your decision was not saved. Nothing changed … and nobody was told. Your choice and your words are kept here."). A decision that needs a reason cannot be saved without one: Save shows the alert and the field's error, and nothing is sent (section 14, R2).

### 5.1 Claims

| The reviewer reads | Decides |
| --- | --- |
| The claimant's **name** and **role**; **Signed in with** (the stake address, with "Signing in shows only that this person holds a wallet. It is not evidence that they speak for the organisation."); **the email address**, with Confirmed `<date, time>` (success badge) or Not confirmed · link sent `<date>`, expires `<date>` (warning), and the domain the public record names for the entity; **the claim code** in a code block; **Published at** (the link, opened by the reviewer: "1694.io does not fetch or check the page for you."); **the note**; the entity (initials or logo, kind, claimed or not, View profile) | **Start review** (Submitted → In review); then **Approve** or **Decline**, with a reason the claimant reads (required to decline) |

The list's columns: Entity (with kind and "not claimed" or "managed by N accounts"), Claimant (name, role), Email address (Confirmed / Not confirmed), Sent, State (Submitted, In review · you, Waiting for the email; Already managed). Oldest first.

- A claim whose email address is **not confirmed** can be read but not decided: the panel says "You can decide once the claimant confirms the email address…" and Approve is disabled (board `Review: Claims, email not confirmed`). Decision 12.4.
- **Start review** tells the claimant "Your claim is being checked." Spec 17 section 7.3 gives the claimant's band for In review; this is the moment it starts.
- A claim on a profile that **already has a manager** carries the warning alert "This profile already has a manager…" and Approve reads "Wanjiru Kamau also manages the profile from now on." (board `Review: Claims, already managed`). Section 7.

### 5.2 Disputes

| The reviewer reads | Decides |
| --- | --- |
| **What it is about** (the five subjects of spec 17 section 7.4), **what is wrong, and how to check it**, **where to reach them** (the email address, "Not signed in…"), the entity, and **Change it**: "Closing a dispute changes nothing by itself. Revoke the link, remove a manager or untie an action where it lives" with Open `<entity>` in Entities | **Closed with a change** or **Closed with no change**, each with words the person who raised it reads (required either way) |

A dispute is never public (spec 17 decision 7): closing it **adds nothing to the Record**; what the reviewer changed because of it is recorded where it is changed (a revocation, a removed manager).

### 5.3 Changes waiting

A change to a **name, logo or website** (spec 17 section 11.1). One item is one entity's pending changes; each change is a card: **Now on the profile** beside **Asked for** (the logo as both tiles, with the file's type, size and "I have the right to use this logo" ticked), and **Approve** / **Refuse**, with a reason when refused. A website whose domain is not the one the claim was checked against carries a warning line in `status.warning`: "The new domain is not the one the claim was checked against…". The panel totals "2 to approve, 1 to refuse" and shows every entry and message at once; **Save decisions** saves all.

### 5.4 Plutus scripts

The reader sees **the action** (title, id, deposit return address with "A script address: no key can sign a message for it."), **the transaction** (hash and index, block, time; the metadata under label `1694` with the challenge), **the script** (hash, Plutus version, size, the CBOR as on chain in a code block, View the script on the explorer ↗) and **What to check** (three lines: the script lets the entity's own key, and no other, spend; the transaction spends from that address or is signed as the script requires; the metadata names this action and the challenge). Decides: **Publish the link** or **Refuse** (reason required; the manager sees Proof failed with it).

### 5.5 Ties ("An action that is not listed")

The reader sees **the action** (title, id, kind, submitted date, the authors in its metadata, "Tied today to: No entity"), **what the manager says** and their evidence link, and **what the chain shows** (whether the deposit returns to a link in force on this entity; "A linked return address shows who gets the deposit back, not who wrote the action."). Decides: **Tie the action to `<entity>`** or **Refuse** (reason required). Tying makes the action page read "Tied to this action by a person at Lido Nation" (spec 17 section 9).

## 6. Entities: wallet links in force, managers, merging

`/review/entities` searches names (as the directory) and lists Entity, Kind, Managers, Links in force, Waiting. One entity's page shows:

- **Wallet links in force (N)**: every link that is Linked or Last confirmed, as the public row (address, state badge, the statement with the action, the method and date), each with **Revoke**. Revoke opens a dialog with the address, **Reason (shown in the Record)** (required), What this writes, **Revoke link** / Keep link. Revoked links move to **Ended**, with "Revoked by Lido Nation, `<date>`" and the reason. `Review: Entity, no link in force` is the empty state.
- **Managers (N)**: each manager's name, role and "claim approved, since `<date>`", with **Remove manager** (dialog; reason required; the removed manager reads it). "Each manager is an account with its own approved claim. A manager who leaves, or is removed, keeps no access; their links stay until withdrawn or revoked."
- **The same organisation listed twice?** › Merge with another entry (section 6.1).

### 6.1 Merging two entries

Board `Review: Merge entries`: the two entries side by side (one column each on a phone), each with its address, how and when it was created, claimed or not, its actions and proposals and its links; a radio chooses **which stays** (default: the claimed one, else the older). **What happens**: the address of the one that goes redirects permanently to the one that stays; its actions, proposals and groups are tied to the one that stays; both Records are kept and joined by date and gain "Merged with `<entry>`"; managers, links and claims move, and a claim waiting on the entry that goes moves with its place in the queue. **Merge the entries…** opens the confirmation ("This cannot be undone here."), then `Review: Merge entries, merged`. Decision 12.11.

## 7. More than one manager (the public side)

Drawn on page 32 from the boards of page 28, changed only where shown:

| Board | What changes |
| --- | --- |
| `Entity: signed in, someone else manages it` | The band "You do not manage this profile" gains: "If you also work for Kijani Labs, you can ask to manage it too: your claim is checked the same way, and no one loses access." and **Ask to manage this profile** (secondary). This is where a second person starts; the profile still has no "Claim this profile" |
| `Claim: profile already managed` | The claim form of spec 17 under the title **Ask to manage Kijani Labs too**, with the warning alert "Kijani Labs already has a manager. Approving your claim adds you as a second manager and removes no one… The manager is told that someone asked, not who; if your claim is approved, they are told your name and role." Same fields, same review |
| `Entity: manager, someone asked to manage it too` | Each manager's band is preceded by the warning alert "Someone asked to manage this profile too. On `<date>` another account sent a claim… you are told who it is only if it is approved. If you think it is wrong, raise a dispute." |
| `Entity: manager, a second manager approved` | Success alert: "`<Name>`, `<role>`, manages Kijani Labs with you from `<date>`. Each manager can do everything you can. To have a manager removed, raise a dispute: a person at Lido Nation decides." |
| `Edit details: who manages this profile` | A section after the form: each manager (name, role, since), "(you)" on one's own, **Stop managing this profile**, and "To have another manager removed, raise a dispute…" with Raise a dispute. A manager cannot remove another manager |
| `Edit details: stop managing` | Dialog: "You lose Edit details and Linked wallets at once. `<Other>` still manages Kijani Labs. Your links stay until a manager withdraws them." **Stop managing** / Keep managing |
| `Entity: no longer a manager` | A removed manager sees the visitor's profile with the warning alert "You no longer manage this profile. Removed by Lido Nation on `<date>`. The reason, in the reviewer's words: …" |

## 8. What each decision writes

Also drawn as the board `Reference: what each decision writes`. Every decision is kept in a **private review log** with the reviewer's stake address and the time; the public Record never names a person ("By" is The entity, Lido Nation or Public record, spec 17 section 11.3). `<…>` is filled in. Words a person reads arrive by email (from `hello@1694.io`, [#495](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/495)) and on the profile where spec 17 shows them.

| Decision | Adds to the public Record | Who is told, and the exact words |
| --- | --- | --- |
| Start the review of a claim | Nothing | The claimant: "Your claim is being checked. Started `<date>`. A person at Lido Nation may write to you at `<email>`." |
| Approve a claim | "Claim approved: the profile is managed by the entity" · By Lido Nation | The claimant: "Your claim was approved on `<date>`. You now manage this profile: add your details, then link a wallet if you want to." |
| Approve a claim on a profile that has a manager | "A second manager was approved" · By Lido Nation | The claimant: as above. Each manager: "A second manager was approved for `<entity>` on `<date>`: `<name>`, `<role>`." |
| Decline a claim (reason required) | Nothing: a declined claim is never public | The claimant: "Your claim was declined on `<date>`. The reason, in the reviewer's words: "`<reason>`"." with Start a new claim, Ask for another look |
| A claim is sent on a profile that has a manager | Nothing | Each manager: "Someone asked to manage this profile too…" (section 7) |
| Close a dispute with a change (words required) | Nothing for the dispute; the change itself is recorded where it is made | The person who raised it: "Your dispute about `<entity>` was closed on `<date>`. What changed: "`<words>`"." |
| Close a dispute with no change (words required) | Nothing | The person who raised it: "Your dispute about `<entity>` was closed on `<date>` with no change: "`<words>`"." |
| Approve a new name, logo or website | "Name changed from "`<old>`" to "`<new>`"" / "Logo added" or "Logo changed" / "Website changed from `<old>` to `<new>`" · By The entity | The manager, beside the field: "`<Field>`: approved, shows now." |
| Refuse a new name, logo or website (reason required) | Nothing: nothing changed on the profile | The manager, beside the field: "`<Field>`: refused. The reason, in the reviewer's words: "`<reason>`"." |
| Publish a link proved by a Plutus script | "Wallet linked: `<address>` controls the address the deposit of "`<action>`" returns to · proved by a transaction, checked by a person" · By The entity | The manager: "Your link was published on `<date>`." Linked wallets: Linked |
| Refuse a link proved by a Plutus script (reason required) | Nothing | The manager, on Linked wallets: Proof failed, "The reason, in the reviewer's words: "`<reason>`"." Start again |
| Revoke a wallet link (reason required) | "Link revoked by Lido Nation: `<address>`. Reason: "`<reason>`"" · By Lido Nation | Each manager, on Linked wallets: Revoked by Lido Nation, the date and the reason |
| Tie an action to an entity | "Governance action "`<title>`" tied to this entity" · By Lido Nation | The manager: "The action "`<title>`" is now listed on your profile." |
| Refuse to tie an action (reason required) | Nothing | The manager: "We did not tie "`<title>`" to your profile. The reason, in the reviewer's words: "`<reason>`"." |
| Remove a manager (reason required) | "A manager was removed by Lido Nation" · By Lido Nation (never who) | The removed manager: "You no longer manage `<entity>`: removed by Lido Nation on `<date>`. The reason: …" Each other manager: "A manager of `<entity>` was removed by Lido Nation on `<date>`." |
| A manager stops managing | "A manager stopped managing the profile" · By The entity | Each other manager: "A manager of `<entity>` stopped managing it on `<date>`." |
| Merge two entries | On the entry that stays: "Merged with `<entry that goes>`: the same organisation was listed twice" · By Lido Nation; both Records joined | Each manager of either entry: "`<entry that goes>` was merged into `<entry that stays>` on `<date>`." |

## 9. States and coverage

Every board is drawn at **1280 px and 375 px, in light and dark** (the ticket's coverage), English only. `Review: choose a queue` is 375 px only (it does not exist at 1280); the reference sheet is 1280 light only.

| Asked for by the ticket | Boards (each × 4) |
| --- | --- |
| Each queue: loading, empty, could not load, one item open, decided, a decision that failed to save | `Review: <Queue>, loading` / `, nothing waiting` / `, could not load` / `, one open` / `, decided` (Claims: `, approved`) / `, could not save`, and the list `Review: <Queue>`, for Claims, Disputes, Changes waiting, Plutus scripts, Ties. Wallet links: `Review: Entities, loading`, `Review: Entity, no link in force`, `Review: Entities, could not load`, `Review: Revoke a link`, `Review: Link revoked`, `Review: Revoke a link, could not save` |
| The board for the empty reason | `Review: Claims, decline without a reason`, `Review: Disputes, no reason given`, `Review: Changes waiting, no reason given`, `Review: Plutus scripts, no reason given`, `Review: Ties, no reason given`, `Review: Revoke a link, no reason`, `Review: Remove a manager, no reason` |
| How a reviewer reaches the queues; an account not on the list | `Account menu: reviewer`; `Review: not on the list` |
| Merging two entries | `Review: Merge entries`, `… confirm`, `… merged` |
| A second manager; the first manager told; removing a manager | Section 7 boards; `Review: Remove a manager`, `Review: Manager removed` |
| Claims also | `Review: Claims, in review`, `… declining`, `… already managed`, `… email not confirmed`; `Review: Entities`, `… nothing matches`; `Review: choose a queue` |

Not drawn, with the reason: hover and focus of each control (the library's variants apply); the email messages' layout (#495); a second reviewer looking at a claim another reviewer started (the badge reads "In review · started by `<reviewer>`" and the decision is open to either; no lock); undoing a decision (decision 12.10).

## 10. Responsive behaviour, keyboard and accessibility (requirements for the build; Penpot cannot show them)

- Reading order: the item's sections, then the decision panel, on every width. "Go to your decision" (phone) is a skip link to the panel's heading.
- The queue column is a `nav` with `aria-current="page"` on the selected queue; counts are part of each link's name ("Claims, 4 waiting"). The Select on a phone is a labelled select of the same six.
- The table is a real table with column headers; each row's first cell is the link to the item (the whole row is clickable, one tab stop per row).
- Choices are a radio group with a legend ("Your decision"). The reason field is required only when the chosen option needs it; on Save without one, focus moves to the alert, which links to the field; the field has `aria-invalid` and its message is its description.
- A save in progress disables Save and shows the pending Button ("Saving…"); the result (success alert or failure alert) is announced. A failed save keeps the choice and the words.
- Dialogs move focus to their title, keep it inside, close on Escape and Keep/Cancel, and return focus to the control that opened them.
- Every count and state is in words as well as colour (badges carry text and a mark). Targets are at least 40 px high (44 px hit areas around links on phones).

## 11. Data contract (proposed)

Every route below answers **404** unless the session's stake address is on the allow-list, checked on each request. Every write takes `reason` where section 8 requires one and is refused with 422 without it; every write appends to `review_log` (id, reviewer stake address, item, decision, reason, time) and, where section 8 says so, to the entity's public Record, **in one transaction** with the change itself.

| Method and path | Returns or does |
| --- | --- |
| `GET /api/review/queues` | Counts per queue (for the account menu and the column) |
| `GET /api/review/claims?state=` | Claims oldest first: entity (id, name, kind, managers count), claimant (name, role), email (address, confirmed at), code, published link, note, signed-in stake address, sent at, state, started by |
| `POST /api/review/claims/:id/start` | Submitted → In review; notifies the claimant |
| `POST /api/review/claims/:id/decision` `{decision: approve\|decline, reason?}` | 409 if the email is not confirmed or the claim is not In review |
| `GET /api/review/disputes`, `POST …/:id/close` `{changed: bool, words}` | |
| `GET /api/review/changes`, `POST …/:entityId/decisions` `{changes: [{field, decision, reason?}]}` | All in one transaction |
| `GET /api/review/plutus`, `POST …/:id/decision` `{decision: publish\|refuse, reason?}` | |
| `GET /api/review/ties`, `POST …/:id/decision` `{decision: tie\|refuse, reason?}` | |
| `GET /api/review/entities?q=`, `GET /api/review/entities/:slug` | Links in force, ended links, managers |
| `POST /api/review/links/:id/revoke` `{reason}` | |
| `POST /api/review/entities/:slug/managers/:accountId/remove` `{reason}` | |
| `POST /api/review/entities/:slug/merge` `{into: slug}` | Redirect, moves, joined Record |
| `POST /api/entities/:slug/managers/me/leave` (a manager, not a reviewer) | |

## 12. Decisions taken in this pass at their defaults: for Darlington

| # | Question | Default drawn |
| --- | --- | --- |
| 1 | How a reviewer reaches the queues | An item **Review** with the number waiting in the account (wallet) menu, only for allow-listed accounts; `/review`. Nothing in the header or footer |
| 2 | What others see | The site's not-found page at every `/review` address, signed in or not; the API answers 404 |
| 3 | The order of a queue | Oldest first. No filters in this pass |
| 4 | A claim whose email is not confirmed | Listed and readable, not decidable |
| 5 | Starting a review | One button, Start review, which tells the claimant; any reviewer may then decide; no lock between reviewers |
| 6 | Closing a dispute | Adds nothing to the Record; the person who raised it is told in the reviewer's words; the change is recorded where it is made |
| 7 | A refused change, script or tie | Adds nothing to the Record; only the manager is told, with the reason |
| 8 | Who an approved name, logo or website change is "By" | **The entity** (it asked; a person approved). The alternative is "Lido Nation" |
| 9 | A second manager | Starts from the band on a claimed profile (Ask to manage this profile); same form and review; the managers are told that someone asked, not who, and the name and role once approved |
| 10 | Undoing a decision | Not from the queue. An approved claim is ended by removing the manager; a published link by revoking it; a tie by … (open, 12.14) |
| 11 | Merging | The reviewer chooses which entry stays (default the claimed one, else the older); the other address redirects permanently; everything tied to it moves; both Records are joined and gain "Merged with…"; managers of both stay managers |
| 12 | Removing a manager | Only a person at Lido Nation, with a reason the removed manager reads; the Record says "A manager was removed by Lido Nation", never who. A manager can stop managing on their own |
| 13 | Language | The reviewer's screens are English only |
| 14 | Open: untying an action | Not drawn. Proposed: a reviewer can untie from the entity page, with a reason, Record "Governance action "…" no longer tied to this entity" |
| 15 | Open: the last manager leaves or is removed | Not drawn. Proposed: the profile becomes Not claimed; its links stay in force until withdrawn or revoked, and the status reads "Not claimed" with the links still listed |

## 13. Acceptance criteria for implementation

1. Every `/review` page and every `/api/review` route answers 404 to an account not on the allow-list and to anyone signed out; an allow-listed account sees the Review item in the account menu, with the count.
2. Each queue renders the eight states of section 5, at 375 and 1280 px in both themes, as drawn.
3. A decision that needs a reason cannot be saved without it (client and server, 422), and the page shows the alert and the field error of the `no reason` boards.
4. Each decision adds exactly the Record entry of section 8 (or none) and sends exactly the words of section 8, in one transaction with the change; a failed save changes nothing and keeps the choice and words.
5. A claim with an unconfirmed email cannot be decided (409).
6. A second claim can be started from the band of a claimed profile, and managers are told as section 7 says; a manager can stop managing; only a reviewer can remove another manager.
7. A merge redirects the slug that goes, moves what section 6.1 lists, joins the Records and adds the merge entry.
8. The Record never names a person; the review log does.

## 14. Evidence and open limitations

| Layer | Check | Result |
| --- | --- | --- |
| Structural | `checks/review_boards.py` on the read-back at revision 54 (`python3 review_boards.py --from-page …`) | **9 of 9 pass**: every queue's states (R1), every empty-reason board (R2), "What this writes" on 23 decision families (R3), the not-found page (R4), no header or footer link to the queues (R5), the access, merge and manager boards (R6), all 858 prototype links land on a board of the page (R7), a design note on every board (R8), "verified" nowhere (R9). `python3 -m unittest test_review_boards`: 8 tests pass |
| Structural | Read-back against the build | 280 boards, 34,704 objects, 0 missing, 0 extra, layer order equal |
| Geometry and contrast | lido-design `geometry_audit.py` | **56,832 checks, 0 failed**: 14,304 containment and 14,304 minimum-size (hotspots ≥ 24 px), 10,924 non-overlap of texts, 17,300 text contrast samples (4.5:1, 3:1 from 24 px), each text on the topmost filled layer under it. Dialog boards pair only the layers above the scrim |
| Text fit (offline estimate) | Every text measured with the Source fonts, a 10 % margin for Source Serif 4 and 3 % for Source Sans 3 | 17,300 texts, 0 outside their box |
| Visual | Penpot's own renderer (`render.html`, headless Chromium) | **280 of 280 boards rendered** at revision 54, 0 renderer errors, 17,300 text blocks measured. One block was flagged on the first pass (the breadcrumb "Kijani Labs" on `Review: Claims, one open — 375 — dark`); that board rendered three more times measured 0, and the same text passes on the light board: a font-loading timing of the headless renderer, not a layout fault. Section 14.1 lists what the earlier rounds found |
| Visual | Boards looked at in the native render | The Claims list (1280 dark), a claim in review (375 light), a claim on a managed profile (1280 light), Changes waiting (375 light), a Plutus script (375 dark), a dispute closed (1280 light), the Entity page (1280 light), merging, confirm (375 light), the account menu (1280 light), not on the list (375 dark), choose a queue (375 light), Ask to manage (1280 light) and the reference sheet |
| Prototype | Links and flows | 858 links and 8 flows declared and resolved. **Not executed** in Penpot's viewer |

### 14.1 Design pass: what the renders found, and the fix

| # | Round | Found | Fix |
| --- | --- | --- | --- |
| 1 | Native render, revision 20 | 18 boards with a text outside its box: the dispute's title at 375 px, "The manager is told" in Changes waiting at 375 px, the band's sentence on `Entity: signed in, someone else manages it` at 1280 px. Penpot sets Source Serif 4 wider than the offline measure | The offline measure wraps with a margin (10 % serif, 3 % sans); boards rebuilt |
| 2 | Native render, revision 20 | Header items and footer links set in a fallback serif, and the breadcrumbs' separators missing, on boards built from page 28 | Copied text keeps no stale layout data (`positionData`), so Penpot lays it out again |
| 3 | Native render, revision 37 | A refusal's reason ran below its text area at 375 px | The text area grows with its text; a check for a field's value outside its box was added to the audit (0) |
| 4 | Native render, revision 37 | `Claim: profile already managed` kept the breadcrumb "Claim this profile", and "What we check" did not move down with the form | Breadcrumb "Ask to manage"; the side panel moves with the form |
| 5 | Native render, revision 37 | A decided item's panel was titled "Your decision" in four queues and "Decision" in Claims | "Decision" (and "Decisions") once decided, everywhere |
| 6 | Native render, revision 37 | The Plutus link's Record entry read "…this action's deposit returns to · by a transaction" with no action | "…controls the address the deposit of "`<action>`" returns to · proved by a transaction, checked by a person" |

Not checked: keyboard, focus, screen reader and real browser behaviour (section 10 are requirements); the viewer walk; emails; translation; implementation parity.
