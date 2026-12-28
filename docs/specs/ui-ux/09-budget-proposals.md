# 09 — Budget proposals: groups, cycles, polls and what reached the chain

Design specification for [#245](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/245). **Design only:** this document does not implement or validate the application.

| | |
| --- | --- |
| Ticket | [#245](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/245) |
| Status | #864 treasury contract figures (sections 6.5, 13, 16, 17 and 18) decided by Darlington, 27 December 2026; #567 treasury-return exception proposed 13 December 2026; spec-owner approval pending; ready for documentation review; design approval and the recorded open checks remain pending; #362 cross-references refreshed 26 November 2026; no change to S09 wallet-link scope |
| Review baseline | #567 proposal review: 13 December 2026; exception approval pending. Earlier documentation review: 22 November 2026. Design-pass evidence checked against the revision-1736 read-back; existing application-code baselines below remain historical and were not revalidated by this docs-only pass. Design approval and the open checks remain pending. |
| Target | Branch from and merge into **`release/2.0.0`**. Exception: #567 is a Preview defect proposal targeting **`dev`**, pending spec-owner approval |
| Code baseline | #567 proposal reviewed against `dev` merge base `72401f279ac02e647922492fb05de883769e948a` (13 December 2026); no runtime change. Earlier documentation update against fetched release `d717a1c4690730d15b3b76eb5f62a04a1c045844` (26 November 2026). Historical application inspection: `40888d98c3229823b4d87eb37dcdc0a028833bfd`, 19 November 2026; existing code links remain pinned there |
| Research | Four funding groups read from public sources on **19 November 2026** (chain tip epoch 668): Cardano mainnet through a public chain API, each group's own site and documents, the metadata of the governance actions, and a public API over Intersect's treasury and vendor contracts. Every figure in this document that is called real comes from that read and is marked verified, reported or unknown in the research dataset. Nothing was filled in |
| Dependencies | [01 — brief](01-redesign-brief.md), [03 — system and shell](03-design-system-and-shell.md), [04 — wallet, ownership and preferences](04-wallet-and-ownership.md), [07 — activity and governance](07-activity-and-governance.md) (governance reference card and tally, sections 7.1 to 7.3; external handoffs, section 8) |
| Decisions | Darlington, 19 and 20 November 2026: the review answers of the first pass (section 16.1) and the decisions for this pass (section 16.2) and those that followed it on 20 November 2026 (section 16.2a), each dated; eight answers of 21 November 2026 on groups, cycles and data (section 16.2c). Four more of the same day, on the group for the Amaru actions (Amaru, with PRAGMA as the MBO it sits under: decision 35 as corrected), withdrawn poll responses, cycle dates and four cycle slugs (section 16.2d). Section 16.2b records the decision on Cardano Builder DAO's figures (both sources, each labelled) with the figures it rests on; section 16.3 lists what is open. Decisions by Q under his delegation of 21 November 2026 are in section 16.3b (decisions 43 to 49) |
| Design source | Penpot `1694.io 2.0`, written and read back at **revision 1467**, page `18 Budget proposals` (321 boards) with 19 boards on `12 Prototype`; references and evidence in section 19. The design pass [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) of 21 November 2026 was written and read back at **revision 1693**: page 18 holds 401 boards in 91 families, and the boards drawn as PRAGMA are Amaru's. Two further writes of the same pass followed: at **revision 1722** page `19 Budget proposals: languages` was added with 250 translated boards in 25 families, and at **revision 1736**, where that S09 pass stood, one Japanese board of that page was corrected (sections 19.1, 19.2d and 19.4a) |

Paths are relative to the repository root. Requirements are proposed build behaviour unless explicitly identified as existing.

**Real and sample data on the boards.** Every board of page 18 ends with a design note that says which it carries. *Real record*: the group, cycle figures, mandate action, proposals and awards are what the public sources showed on 19 November 2026. *Sample data*: the open cycle, and on the interaction-state boards the proposal cards, poll shares, comments, people and usernames, are invented for the design. No budget cycle was open on the read date, so an open cycle can only be shown with sample data.

## 1. Scope and boundaries

A reader can see which group's funding process they are looking at, how that group decides, what it asked the chain for and what the chain answered, what was awarded and what has been paid, and what came back to the treasury. A reader can tell a figure that is measured from one that the organisation has not published. Where a group's mechanism is a DRep poll, a signed-in DRep can answer it after reviewing what will be published, and can change or withdraw that answer while the poll is open; a signed-in ada holder can comment.

- **#245 (this document):** the off-chain proposals list and the proposal page; the group and cycle model; the four summary cards and the cycle figures; the mandate action card in its two forms; the on-chain cards of a proposal; the decision widget per group; the DRep poll, its response flow with change and withdraw, and eighteen dialogs; comments and their Markdown rules; the "not published" stub; the Proposals menu in the header and the new footer links.
- **Separate design tickets:** the on-chain governance actions list and the page of one action ([#361](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/361), now designed on pages 12, 18 and 19; see [spec 14](14-governance-actions.md)); the MBOs & Groups directory and the page per group ([#362](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/362)); Cardano Entities, with the flow by which an organisation links its wallet ([#364](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/364)). ADA Handle is another ticket and is not drawn here.
- **#238:** signing in, session end and the permission matrix (spec 04). Reused, not redrawn.
- **#241:** the governance reference card, the tally per voting body and the external handoff pattern (spec 07). Reused.
- **Not in this ticket:** creating or editing a proposal, voting on a governance action, moderation of comments, translating text written by proposers and commenters.
- **Not 1694.io's to decide:** a group's steps, its cycle names and dates, and how it decides. The page shows them in the group's own words.
- No application code, API or migration is changed by this ticket, and no build tickets are filed with it. The security findings of section 2.1 are tracked in tickets filed separately on 19 November 2026 and are referenced, not restated, here.

## 2. Current implementation: facts and gaps

Read in the source at the pinned commit. Nothing in this section was reproduced against a running service.

| Area | What the inspected source does | Design implication |
| --- | --- | --- |
| Routes | The list is [`/proposals`][f-page] and a proposal is [`/proposals/[proposalid]`][f-detail] | They become `/cardano-governance-proposals` and `/cardano-governance-proposals/{id}`, and the old ones redirect (section 3) |
| List data | [`GET /actions-proposals`][b-ctl-list] takes `page`, `pageSize` (12), `s`, `sortBy`, `sortOrder`, `category`, `committee` and relays to Catalyst Explorer's `/cardano/budget-proposals` ([service][b-svc-list]) | Twelve a page is kept. There is **no cycle and no group** in the request or the response (S6) |
| URL state | The page reads `search`, `page`, `categories`, `committees`, `sort` and `order` from the URL ([`page.tsx` L26–L41][f-page-params]) | The names are kept. `group` and `cycle` are added |
| Filters and sort | [`ProposalFilter.tsx`][f-filter] and [`ProposalSort.tsx`][f-sort] also write the choice to local storage and restore it on a later visit (S8) | The URL alone decides (section 3) |
| Freshness | [`GET /actions-proposals/freshness`][b-ctl-fresh] reports the newest record and whether it is older than a fixed age; the page shows "Data may be stale" whenever it is ([`page.tsx` L122–L130][f-page-stale]) | A closed cycle never receives a new record, so the warning is permanent there (S7). It is shown only while a cycle is open, and never from the age of the data alone (sections 6.4 and 6.5) |
| Poll result | The browser fetches the Yes and the No responses from GovTool, 1,000 a side at most, then the voting power of every DRep in them, and adds them up; the head counts it shows beside them are not capped ([`usePollVotes.ts`][f-pollvotes], [`getBudgetDiscussionPollVotes.ts`][f-pollreq]) | The API returns the tally (S5), frozen at the close from a snapshot (section 13) |
| Responding | [`VotingSection.tsx`][f-voting] shows the poll and takes the response. Where eligibility, the DRep id and the voting power come from is tracked in #359 (not public) | Eligibility, DRep id and voting power come from the server (S2, S3). A review step precedes publishing (section 12) |
| Comments | [`ProposalComments.tsx`][f-comments] posts a comment or a reply; replies nest; a 2,500-character counter is shown. What the API does with a comment is tracked in #358 and #359 (not public) | One level of replies, the destination said at the point of action, and the counter replaced by the Markdown rules of section 14.2 |
| GovTool sign-in | Commenting and responding need a GovTool sign-in. How it is held is tracked in #357 and #360 (not public) | S1 and S4 |
| Intersect | The word appears as a list figure (proposals that name Intersect to administer their funds) and Intersect's logo ships in the repository ([`VoltaireMenu.tsx` L46][f-menu], `frontend/public/img/logos/intersect-logo.png`) | The figure is a property of a proposal. It is a different thing from the group that runs the cycle (section 4) |

### 2.1 Source findings that become build requirements

Each was re-read in the source at the pinned commit on 19 November 2026. They are requirements on the build, not on the drawings. Scope lives in the tickets named in the last column; this table only says what the design relies on.

| # | Finding in the inspected source | What the design relies on | Ticket |
| --- | --- | --- | --- |
| S1 | Saved GovTool sign-ins. Detail in #357 (not public) | A saved GovTool sign-in is reachable only by the signed-in account it belongs to | #357 (hotfix, targets `dev`), [#360][t360] for 2.0 |
| S2 | The comment and poll-response routes. Detail in #358 and #359 (not public) | Only a signed-in 1694.io session can publish; the body is checked | [#359][t359]; #358 (hotfix, targets `dev`) |
| S3 | The DRep id, the voting power and the eligibility of a poll response. Detail in #359 (not public) | "Responding as" in the review dialog and the weight of a response are facts from the server. A holder who is not a DRep is told so by the API, not by the page | [#359][t359] |
| S4 | The GovTool sign-in in the browser. Detail in #360 (not public) | The GovTool sign-in is held by the server | [#360][t360] |
| S5 | Poll shares are computed in the browser from two calls of at most 1,000 responses each ([`getBudgetDiscussionPollVotes.ts` L9][f-pollreq]) and a third for voting power ([`usePollVotes.ts` L14–L70][f-pollvotes]). A poll with more than 1,000 responses on one side is silently under-counted, and two readers can see different shares | One tally per poll from the API, with the number of responses, the power on each side, and which power was used: live, or the snapshot at the close (section 13). **Decided 20 November 2026: tallies are computed by the server** | To file: section 17.3 |
| S6 | No cycle exists in the data: the list request has no such parameter, and the proposal record carries none | Section 4 is a data requirement before it is a screen | To file: section 17.3 |
| S7 | The stale warning depends only on the age of the newest record (a fixed threshold in today's code), so it shows for good once a cycle has closed | Stale is a state of an open cycle only, and is not computed from age (section 6.5); a closed cycle says its record is final | To file: section 17.3 |
| S8 | Filters and sort are restored from local storage (`proposal_filters`, `proposal_sort`) when the URL does not carry them | A link shows the same list to everyone: the URL alone decides | To file: section 17.3 |
| S9 | The stale line is hard-coded English in [`page.tsx`][f-page-stale]; the CSV is assembled in the browser ([`ProposalDownloadButton.tsx`][f-dl]); the list API calls search `s` while the page calls it `search`; the poll calls go from the browser straight to GovTool's API host rather than through the 1694.io API | Smaller items for the build tickets: one name per parameter, translated strings, a download that covers the whole filtered cycle, and one origin for reads | To file: section 17.3 |

#357 to #360 are not public, and this repository is. For S1 to S4, and for the three rows of section 2 that name those tickets, this section states requirements only. The detail of findings S1 to S4 is kept in those tickets and is restored here once the fixes are released. Earlier revisions of this file and of the related merge requests, which carried that detail, remain in the repository's history and in merge request history: history is not rewritten (decided 21 November 2026; section 16.3b). The remedy is the fix: #357 and #358 as hotfixes on the live site, and #359 and #360 for 2.0.


## 3. Routes and URL parameters

| Route | Purpose |
| --- | --- |
| `/cardano-governance-proposals` | **Off chain.** The list for one group and one of its cycles. This document |
| `/cardano-governance-proposals/{id}` | One proposal or award. This document |
| `/cardano-governance-actions` | **On chain.** The list of governance actions. Designed in [spec 14](14-governance-actions.md) (#361, Penpot page `25 Governance actions`); on page 12 of the prototype the placeholder was replaced by the designed list on 25 November 2026, and on page 18 at its six sizes on 26 November 2026. Page 19’s ten translated copies were replaced the same day (five languages, 1280/375 px light; unreviewed drafts, no interactions) |
| `/cardano-governance-actions/{governance action id}` | One governance action. Where "View the action" leads. Designed in [spec 14](14-governance-actions.md) (#361); on page 12 of the prototype the placeholder was replaced by the designed page on 25 November 2026, and on page 18 at its six sizes on 26 November 2026. Page 19’s ten translated copies were replaced the same day (five languages, 1280/375 px light; unreviewed drafts, no interactions) |
| `/cardano-mbos-groups` | **MBOs & Groups.** Footer link only. [#362 design and current evidence](15-mbos-and-groups.md#13-completion-coverage-and-evidence--26-november-2026); not an implemented route |
| `/cardano-funded-entities` | **Cardano Entities.** Footer link only. #364; placeholder |

Today's routes are `/proposals` and `/proposals/{id}` (section 2). Both redirect permanently to `/cardano-governance-proposals` and `/cardano-governance-proposals/{id}` and keep their parameters. No route and no parameter uses the word "administrator".

Parameters of the list:

| Parameter | Values | Default when absent | Notes |
| --- | --- | --- | --- |
| `group` | the slug of a group: `intersect`, `amaru`, `cardano-builder-dao`, `alphagrowth` | `intersect` | Decides which cycles, filters, steps, decision widget and funding model apply. The word is **group**, not administrator |
| `cycle` | the group's own slug for one of its cycles: `2025-cardano-budget`, `cardano-budget-2026`, `round-1`, `round-2`, `amaru-treasury-withdrawal-2025`, `amaru-treasury-withdrawal-2026`, `cardano-prime` | that group's newest cycle that has records | Never assumed to be a year and never parsed as a date; cycles sort by the position the group gives them. Example: `?group=intersect&cycle=2025-cardano-budget` |
| `search` | text | none | Shared by every group |
| `sort`, `order` | as today | `updatedAt`, `desc` | Shared. Choices that depend on a poll appear only where the group's mechanism is a DRep poll |
| `page` | 1 and up | 1 | Twelve a page |
| `onchain` | `linked`, `not-linked` | none | Shared: whether the proposal is linked to a governance action |
| the group's own filters | as the group record defines them | none | **Group-specific.** `categories` and `committees` are Intersect's. Another group brings its own, or none |

Rules:

1. **The URL alone decides.** Group, cycle, search, filters, sort and page are read from the address and from nowhere else. Nothing is restored from local storage (S8).
2. Changing any control rewrites the address without adding a history entry for each keystroke; changing group, cycle, a filter, the search or the sort returns to page 1.
3. **Changing cycle** keeps the group, the search, the sort and the filters.
4. **Changing group** resets the cycle to that group's default and drops every group-specific filter. Search, sort and `onchain` are kept.
5. **An unknown `group`** falls back to `intersect`. The address is replaced with the corrected one and a notice says so (`Proposals: unknown group in the address`).
6. **An unknown `cycle`** for the chosen group falls back to that group's default with the same kind of notice (`Proposals: unknown cycle in the address`, drawn at revision 1693: "Intersect has no cycle “round-1”", with a sentence that names the address asked for and the corrected one).
7. **A filter the chosen group does not have** is dropped from the address with a notice that names it (`Proposals: filter dropped from the address`, drawn at revision 1693 on Cardano Builder DAO's list: "The Category filter was removed", with a sentence that says whose filter it is and gives the corrected address).
8. The proposal page takes no parameters. Its group and cycle come from the record and are shown in the breadcrumb and the first two badges.
9. Canonical and shared links always carry `group` and `cycle`.

**The slugs are decided** (Darlington, 21 November 2026, asked whether the group and cycle slugs stand as drawn: "This is fine"; decision 30). Groups: `intersect`, `amaru`, `cardano-builder-dao`, `alphagrowth`; `amaru` stands where `pragma` was drawn when he answered, because the group is Amaru and not PRAGMA (decision 35, section 4.1a). Cycles: `2025-cardano-budget` (Intersect, "2025 Cardano Budget"), `round-1` (Cardano Builder DAO, "Round 1"), `cardano-prime` (AlphaGrowth, "Cardano PRIME"). The research dataset's own keys (`building-on-cardano`, `alpha-growth`, `intersect-2025`, `cbdao-round-1`) are not used in an address. The other cycles named in section 4.1 had no slug written before this decision; formed the same way from the group's own label they are `cardano-budget-2026`, `round-2`, `amaru-treasury-withdrawal-2025` and `amaru-treasury-withdrawal-2026`. **Darlington accepted these four on 21 November 2026** ("go with your recommendations", decision 38). The group for the two Amaru cycles is Amaru with the slug `amaru` (section 4.1a), for example `?group=amaru&cycle=amaru-treasury-withdrawal-2026`. `pragma` is not a group slug: it was never released, so nothing redirects from it, and `?group=pragma` is an unknown group under rule 5.

## 4. Groups

### 4.1 What a group is

A group is an organisation that runs a funding process with Cardano treasury funds. It is of one **kind**: a member-based organisation (MBO), a DAO, or another group (an association, a company running a programme, an open-source project). There are four, each with its real record. All four are drawn as they stand; the fourth, Amaru, was drawn under PRAGMA's name until revision 1693 and is drawn as Amaru since ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367), section 4.3):

| Group | Slug | Kind | Funding model | Cycles as the group names them | Decision mechanism | Mandate action |
| --- | --- | --- | --- | --- | --- | --- |
| **Intersect** | `intersect` | MBO | Each proposal on chain | "2025 Cardano Budget", "Cardano Budget 2026" | DRep poll | 2025: the Budget Info Action `e14de8d9…#0` |
| **Amaru** | `amaru` | Group; label "Open-source project" (decision 39) | Each proposal on chain | "Amaru Treasury Withdrawal 2025", "… 2026" (the titles of the withdrawals) | The Amaru maintainer committee; no poll | 2025: the Info action `bd488931…#0` |
| **Cardano Builder DAO** | `cardano-builder-dao` | DAO | Lump sum, then its own distribution | "Round 1", "Round 2" | Vote of the DAO's members | The lump-sum withdrawal `8ad3d454…#26` |
| **AlphaGrowth** | `alphagrowth` | Company running a programme | Lump sum, then its own distribution | "Cardano PRIME" | A seven-member Operating Group | The lump-sum withdrawal `529dccaa…#0` |

- **PRAGMA's kind is MBO** (Darlington, 20 November 2026: "PRAGMA is technically an MBO. Lets store it as that"; and 21 November 2026: "Correct, PRAGMA=MBO like intersect. Amaru group"). It is stored as an MBO and carries the same badge as Intersect, "Member-based organisation". The first pass stored it as an association. **PRAGMA is not one of the four groups of this page** (section 4.1a): it has no group card, no list and no slug here. It appears as an MBO on MBOs & Groups (#362), where the sentence "a member-based organisation (MBO) for open-source Cardano software" belongs, and as the link from Amaru's group card.
- **Amaru's kind is Group**, the existing value for a group that is neither an MBO nor a DAO (decided by Darlington, 21 November 2026: "Amaru is the group."; "Amaru group"). The stored kind is not new. Only its display label is: AlphaGrowth's, "Company running a programme", does not describe Amaru, so the badge reads **"Open-source project"** (decided by Darlington, 21 November 2026: "go"; decision 39).
- **Names.** The display name is "Amaru". PRAGMA is the member-based organisation Amaru sits under and is not part of the group's name. PRAGMA says of itself that it does not receive or administer project funding. The group card's description names the Amaru maintainer committee as the body that submits the treasury actions and administers the funds (section 4.1a). "Cardano Builder DAO" is the name on the group's own site, `buildingoncardano.io`, which also uses "CB DAO"; Darlington confirmed on 19 November 2026 that "builder dao" and buildingoncardano.io are the same. The programme page of AlphaGrowth is `alphagrowth.io/cardano-prime/`.
- **Two funding models, two layouts.** Where each proposal goes on chain (Intersect, Amaru) a row of the list is a proposal with its own governance action. Where the group took a lump sum (Cardano Builder DAO, AlphaGrowth) a row is an award inside the group's own process, and the one governance action is the group's. The cards and charts mean different things in each (sections 6 and 7).

### 4.1a Which organisation is the group, and the link to the other one

Decided by Darlington on 21 November 2026.

- Asked whether the group is PRAGMA or the Amaru maintainer committee: "Lets go with the one the put the thing on chain. Then link the Amaru group" (decision 27).
- Asked again, once the chain was read and named no organisation, in four messages, in this order (decision 35):
  1. "PRAGMA commitee, I don't know if Amaru have their own committee you can research that"
  2. "PRAGMA is the MBO" (typed "PGRAMA")
  3. "Amaru is the group."
  4. "Correct, PRAGMA=MBO like intersect. Amaru group"

An earlier text of this section was written from the first two messages alone and recorded PRAGMA as the group. The last two correct it, and this section now records the final decision.

1. **The group for the Amaru treasury actions is Amaru**: display name "Amaru", slug `amaru`, kind Group (section 4.1). Its cycles are `amaru-treasury-withdrawal-2025` and `amaru-treasury-withdrawal-2026`, unchanged.
2. **PRAGMA is a member-based organisation, the same kind as Intersect, and is the organisation Amaru sits under** (decisions 20 and 35). It is not a group of this page: no group card, no list, no slug. It appears in two places only: as the link from Amaru's group card, and as an MBO on MBOs & Groups (#362).
3. **The decision agrees with who wrote the anchors.** No field on chain names an organisation as the submitter of the three actions (the table below). What the actions do carry is Amaru's: each anchor is titled "Amaru Treasury Withdrawal", is signed by the four scope owners of the Amaru maintainer committee for that year, and says that committee administers the funds. No anchor lists PRAGMA as an author. So the rule of decision 27, the one that put the thing on chain, and decision 35 give the same answer.
4. **The body that submits the actions and administers the funds is the Amaru maintainer committee** (the research below). It is named in the description of Amaru's group card (section 4.3, item 2). It is not a separate link and not a second organisation on the card.
5. **The other organisation is shown as a link** from the group card (section 4.3) and, once it exists, from the group's page (#362). It is not a second group and has no list of its own.
6. **Where the link goes:** to the other organisation's page on 1694.io if it has one (a group page of #362 or an entity page of #364), otherwise to its own page, as an external handoff (section 15.1). For Amaru the address stored is `https://pragma.io/`.
7. **What the link is labelled:** the relation in plain words, then the organisation's name. For Amaru: **"A project of: PRAGMA ↗"**.

**What the chain shows** (read on 21 November 2026 from the public chain API of the research, for the three actions: the Info action `bd488931…#0`, the 2025 withdrawal `60ed6ab4…#0` and the 2026 withdrawal `2f2fc253…#0`).

| Evidence | What it shows |
| --- | --- |
| The submitting transaction | Carries no name. The Info action was paid for from a script address and a key address; the two withdrawals from key addresses. No address is published as PRAGMA's or as the committee's in the research |
| The deposit return address | A script stake address on all three (`stake179vw36…` on the two 2025 actions, `stake17yyule…` on the 2026 one). The chain does not say whose script it is |
| The authors of the anchor metadata | Four signed authors on each action, all individuals: the four scope owners of that year (the next table). **No anchor lists PRAGMA as an author** |
| The text of the anchors | Titles: "Amaru Treasury Withdrawal 2025" and "… 2026". "Amaru is a multi-entity effort that currently sits under PRAGMA"; "The Amaru maintainer committee will ensure direct budget administration"; the framework it follows is PRAGMA's |

**Does Amaru have a committee of its own? Yes.** Researched on 21 November 2026 from PRAGMA's and Amaru's own pages and repositories and the three anchors; every source below was read that day.

| Question | Finding | Source |
| --- | --- | --- |
| Is there a committee distinct from PRAGMA's bodies? | Yes. PRAGMA has a General Assembly (one delegate of each of its five member organisations), an Administrative Board, a Project Committee, and **one Maintainer Committee per project: "Aiken" and "Amaru"**. "Each project is supervised by a Maintainer Committee, responsible for core development and for managing contributions. Maintainer Committees are self-organizing" | [pragma.io/about](https://pragma.io/about), Structure; [PDR 8, Maintainer Committees](https://github.com/pragma-org/PDRs/blob/main/PDR-0008-Maintainer-Committee/README.md) |
| Its name | **"Amaru maintainer committee"** in the three anchors, on Amaru's treasury page and in the treasury repository, which are the places that state who administers the funds. Amaru's own decision records and its GitHub team write "Amaru maintainers committee" (`@pragma-org/amaru-maintainers-committee`). The label uses the first form | [amaru.global/treasury](https://amaru.global/treasury/); [amaru-treasury README](https://github.com/pragma-org/amaru-treasury/blob/main/README.md); [EDR 018](https://github.com/pragma-org/amaru/blob/main/engineering-decision-records/018-amaru-maintainers-committee.md) |
| Its members and their roles, 2026 | Four scope owners: Matthias Benkort (Core Development; lead maintainer), Paolo Veronelli (Network compliance & Cardano level Testing), Pi Lanningham (Middleware integrations), Damien Czapla (Operations & Use Cases). "Each committee member shall own a budget pertaining to its scope, and administrate that budget over the course of the year alongside other members of the committee" | EDR 018, "Amaru maintainers committee for 2026", committed 10 January 2026; the same four sign the 2026 anchor |
| Its members and their roles, 2025 | Four scope owners held the 2025 budget: Matthias Benkort (ledger and overall architecture), Arnaud Bailly (consensus and simulation testing), Pi Lanningham (ad hoc work and middleware integrations), Damien Czapla (project management, public relations and marketing); the four together held the contingency scope. A fifth member, Santiago Carmuega (networking), "oversees no part of the treasury budget" | The 2025 withdrawal's anchor; [EDR 005](https://github.com/pragma-org/amaru/blob/main/engineering-decision-records/005-amaru-maintainers-committee.md) |
| How it relates to PRAGMA | It is a body inside PRAGMA's structure, not a separate organisation. PRAGMA's Administrative Board appoints the first lead of a maintainer committee; the lead appoints the other members; the committee reports to the board and is overseen by the Project Committee. Amaru's contributing guide: "A maintainers committee is established by the PRAGMA-appointed lead maintainer" | PDR 8; pragma.io/about; [CONTRIBUTING.md](https://github.com/pragma-org/amaru/blob/main/CONTRIBUTING.md), Governance |
| Which body administers the treasury funds | **The Amaru maintainer committee**: "The Amaru maintainer committee ensures direct administration of its budget, assisted with an on-chain smart contract". A scope owner pays out with a second scope owner's approval; the contingency needs all of them. PRAGMA does not: "We will NOT... receive, administer or deploy funding from members or third parties for projects". PRAGMA's part is the framework the committee follows and one control: replacing a scope owner's credential needs "approval by all (5 out of 5) PRAGMA members" | amaru.global/treasury; amaru-treasury README; pragma.io/about; the three anchors |

- **What the card says of the committee.** The committee exists, it is distinct from PRAGMA's board and committees, and its own pages say it administers the funds. The description of Amaru's group card says so in a sentence: the Amaru maintainer committee submits the treasury actions and administers the funds. The label "Funds administered by: Amaru maintainer committee", written here while PRAGMA stood as the group, is withdrawn: the committee is in the description, and the one link is to PRAGMA.
- **The source of that sentence.** The committee has no page of its own. `https://amaru.global/treasury/` is the page of the project's site that names the committee, its scope owners and how it administers the funds; it is listed among the group record's sources and is not the related-organisation link. `https://amaru.global/about/` lists a "Core Team" and contributors and does not name the committee. The record of who sits on it is EDR 018. Confirm that both addresses, `https://amaru.global/treasury/` and `https://pragma.io/`, load **(check: builder)**.
- **Two things a builder should know.** On 21 November 2026 `amaru.global/treasury` still described the 2025 scopes, and `pragma.io/projects/amaru` listed the 2025 scope owners as "Maintainers" (Arnaud Bailly, not Paolo Veronelli). Neither changes the name or the role of the committee.

### 4.2 The group record: everything below is data, not code

| Field | What it holds | Example |
| --- | --- | --- |
| slug, name, kind | The URL value, the display name, MBO / DAO / Group with a display label | `intersect`, "Intersect", "Member-based organisation" |
| funding model | `per-proposal` or `lump-sum` | decides the card set and the row type |
| logo | An official file, with its source, the date it was fetched and the permission to show it; light and dark treatment; the name is always written beside it | section 4.4 |
| participation link | Label and URL of where to take part, optional | "Take part at Intersect ↗" |
| filters | The list of filters this group offers: key for the URL, label, values | Intersect: Category, Committee. The others: none |
| funding steps | Ordered steps in the group's own words, each marked on chain, off chain, DAO contract or mixed | Intersect 2025: ten steps, from "Budget Proposal Submissions" to "Completion, or sweep back to the Cardano treasury" |
| related organisation | Optional: the other organisation of section 4.1a, with its name, the relation in words (the link's label) and the address the link goes to | Amaru's record: "PRAGMA", "A project of", `https://pragma.io/` |
| cycles | Per cycle: slug, the group's own label, position in the group's order, state (not started, open, closed, ongoing), **a start date and an end date, both required** (section 4.5), a stale flag set by hand (section 6.5), and **the mandate action**, optional | "Round 1", closed |
| decision mechanism | Kind (DRep poll, DAO member vote, committee, operating group, none published), title, how it decides, what counts as passed, where the decision is recorded | section 9 |
| sources | Where each part of the record was read, and when | shown in the group card and in "Where this comes from" |

Steps and cycle labels can differ from one cycle of a group to the next (Intersect's 2026 process has eight steps with other names and a 67% poll threshold where 2025 had over 50%), so steps and the poll threshold are held **per cycle**.

### 4.3 The group card on the list

The first card under the page title (`card / group and cycle`):

1. The group's logo, its name, and its kind as a badge.
2. One paragraph in plain words: who runs this process, how the money moves, and that 1694.io shows the record and does not run the process. Amaru's names the Amaru maintainer committee as the body that submits the treasury actions and administers the funds (section 4.1a).
3. The **participation button** where the group has one. It is the only primary button on the page. Intersect: "Take part at Intersect ↗", to `https://hydra-voting.intersectmbo.org/` (found by research on 19 November 2026; it loads; its 2026 round is closed; **confirm at build**). Cardano Builder DAO: "Member portal on Clarity ↗". Amaru and AlphaGrowth have no application page and show no button.
4. Under a rule: **Group**, a menu of the four groups; **Cycle**, a menu of the chosen group's cycles in the group's order, newest first, each with its state; the state badge.
5. One sentence on what that state means, the dates line (every cycle has a start and an end date, section 4.5), the sources badge and the read date.
6. **The link to the related organisation**, where the group record has one (section 4.1a): a text link, not a button, under the paragraph of item 2. On Amaru's card it reads "A project of: PRAGMA ↗" and goes to `https://pragma.io/`. Specified on 21 November 2026 and drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)).

**Amaru's card is drawn** since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)). Until then the boards showed this card under PRAGMA's name, with PRAGMA's mark, the badge "Member-based organisation" and no link. As drawn:

| Part | On the boards |
| --- | --- |
| Name and logo | "Amaru", with Amaru's own lockup (section 4.4) |
| Badge | "Open-source project" (decision 39) |
| Description | "Amaru is an open-source Cardano node written in Rust. The Amaru maintainer committee submits its treasury actions and administers the funds: each year's budget goes on chain as its own treasury withdrawal. 1694.io shows the record and does not run the process." The wording is the pass's (section 16.3b, decision 47) |
| Link | "A project of: PRAGMA ↗", to `https://pragma.io/` |
| Group menu | The second entry of `Proposals: group menu open` reads Amaru |

The boards were renamed with it and kept their ids: `Proposals: PRAGMA` is `Proposals: Amaru` (six boards on page 18, one on page 12), `Proposals: PRAGMA, cycle menu open` is `Proposals: Amaru, cycle menu open` (three boards), and `Proposal: on chain, PRAGMA` is `Proposal: on chain, Amaru` (five boards on page 18, one on page 12). Sections 6.4, 8.4, 9 and 19.1 use the new names; the records of earlier passes (sections 16.2a, 19.2 to 19.2c and 19.4) keep the names the boards had then.

The Group control is a menu, not a radio filter (decision 10, section 16.2): it switches the whole page, so it sits with the cycle and not among the filters. The filter rail, the filter menus and the filter sheet no longer hold it.

### 4.4 Logos

Permission to show the logos of the four groups then drawn (Intersect, PRAGMA, Cardano Builder DAO, AlphaGrowth) was confirmed by Darlington on 19 November 2026. Amaru became a group on 21 November 2026; showing its logo was approved by Darlington the same day, on the same basis as the other groups' logos ("go"; decision 40). On 20 November 2026 he asked for the two that stood as labelled slots to be taken from the groups' own sites ("Lets pull the logos from their website", decision 24). Rule: **the official file, whole and unaltered**; never recoloured, cropped, redrawn or shown larger than the file. The group's name is always written beside the logo and is the text fallback and the accessible name.

All four groups' logos are drawn. Amaru's lockup stands on the group card since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)), in the place where PRAGMA's mark stood until then. Each sits on a tile 40 px high with an 8 px radius, to the left of the group's name.

| Group | File and source URL | Fetched | Format and size | On the boards | Light and dark |
| --- | --- | --- | --- | --- | --- |
| PRAGMA (the MBO: for MBOs & Groups, #362, and wherever the link to PRAGMA carries a mark; no longer a group card on this page) | The mark, `https://pragma.io/favicon.svg`; the same shape the site carries inline as `#logo-mark` | 19 November 2026; read again on 20 November 2026, the same bytes | SVG (vector), viewBox 161 × 120, 258 bytes, one colour `#81D1A6` | Drawn as a path from the file, 32.2 × 24 px on a 48 × 40 tile, on the group card until revision 1693. Amaru's lockup stands there since | Fixed dark tile in both themes |
| Amaru | The lockup (mark and the word "Amaru"), in the site's own two versions: `https://amaru.global/_astro/logo-light.C5lipD4m.svg` (dark lettering) and `https://amaru.global/_astro/logo-dark.De0RyNtz.svg` (white lettering). They are the two files the README of [`pragma-org/amaru`](https://github.com/pragma-org/amaru/blob/main/README.md) shows, chosen there by colour scheme. The mark alone: `https://amaru.global/layout/logo-icon.svg`, the same bytes as the site's `favicon/favicon.svg` | 21 November 2026 | SVG (vector), all three, paths only, no embedded bitmap. Lockups: viewBox 2998 × 785, 5,754 bytes (light) and 5,769 bytes (dark). Mark: viewBox 800 × 800, 1,623 bytes. The mark is one radial gradient, `rgb(48,228,161)` to `rgb(48,207,178)` to `rgb(49,130,243)`; the lettering is `rgb(37,37,37)` or white | **Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367))**: the lockup as vector paths from the file, whole and in its own proportions (3.82 to 1), 91.7 × 24 px on a 108 × 40 tile. For the build: the mark alone below 768 px if the name does not fit beside the lockup, as for Cardano Builder DAO | **Light theme:** `logo-light` on a light tile (the light theme's `surface.sunken` with its `border.subtle`). **Dark theme:** `logo-dark` on the dark tile. The project's own two versions, as for Intersect; no plate is needed. The mark is the same in both |
| AlphaGrowth | The white lockup, `https://alphagrowth.io/branding/header-logo-9b1f283b891757f2d8096e01bed5fd37.svg`, from the press kit at `https://alphagrowth.io/branding` (lockup, wordmark, symbol; colours and spacing stated) | 19 November 2026; read again on 20 November 2026, the same bytes | SVG (vector), viewBox 147 × 20, 9,214 bytes, white | Drawn as paths from the file, 102.9 × 14 px on a 127 × 40 tile | Fixed dark tile in both themes |
| Intersect | `https://intersectmbo.org/wp-content/uploads/2026/01/Logo-1.png` (white), the logo in the site header; and `https://intersectmbo.org/wp-content/uploads/2026/01/Logo.png` (blue, `#3052F5`), the same drawing from the same folder of the site | 20 November 2026 | PNG with transparency, 135 × 47 px each; 1,404 and 1,897 bytes | The file itself, placed as an image at 80.4 × 28 px on a 96 × 40 tile (shown smaller than the file) | **Dark theme:** the white file on the dark tile. **Light theme:** the blue file on a light tile (the light theme's `surface.sunken` with its `border.subtle`). The site's own two versions; no plate is needed |
| Cardano Builder DAO | The lockup `https://buildingoncardano.io/images/cbdaoLogo.webp` and the icon `https://buildingoncardano.io/images/cbdaoIcon.webp`, the two images the site carries | 20 November 2026 | WebP with transparency; lockup 3,196 × 1,160 px, 41,062 bytes; icon 4,329 × 3,462 px, 88,338 bytes. Both white | The file itself, placed as an image. From 768 px: the lockup at 110 × 39.9 px, which fills a 110 × 40 tile (the file carries its own clear space). Below 768 px: the icon at 50 × 40 px on a 50 × 40 tile, so that the name fits beside it | **Neutral plate.** The site publishes white files only (its pages are dark), so both sit on the fixed dark tile in both themes |

- **The dark tile** is the dark theme's `surface.sunken` with its `border.subtle`, in both themes, like the footer logo. It is the neutral plate for every file that is drawn for a dark ground: PRAGMA, AlphaGrowth and Cardano Builder DAO. On the light theme it reads as a dark chip beside the name; on the dark theme it is one step darker than the card.
- **Amaru's files, as found.** The site's header carries the mark and a separate wordmark file (`/layout/logo-wordmark.svg`, viewBox `600 0 2598 785`, dark lettering only; the site turns it white in its dark theme with a CSS filter, which this spec's rule against recolouring does not allow, so the two lockup files are used instead). The repository itself holds no logo file: its README links the two lockups on `amaru.global`. The `_astro` addresses carry a build hash and can change when the site is rebuilt: ship the files, do not link to them. SHA-256: `logo-light` `354141cf…fdb959`, `logo-dark` `7c036622…f15fee`, `logo-icon` `baf9eca1…084b1e`. The two lockup files drawn at revision 1693 match these hashes. No brand or press page states terms of use for the logo; it is shown on the basis of decision 40.
- **Looked for and not found.** Intersect: no vector file and no larger bitmap. The site has no brand or press page (`/brand`, `/brand-assets`, `/press` and `/media-kit` answer "not found"), its favicon `favicon-intersect.svg` wraps a 32 × 32 px bitmap, the header's image has no larger `srcset` entry, the home page carries no inline SVG of the logo, and the 25 pages read all show the same PNG. Cardano Builder DAO: no SVG or PNG of either image, no brand page, and a 256 × 256 px `favicon.ico` that is smaller than the icon file.
- **Unaltered, and checked.** The four bitmap files stored in the design file were read back from Penpot and are byte for byte the files on the two sites (SHA-256: `Logo-1.png` `dfab3ccd…51e924`, `Logo.png` `0b12d182…e14f368`, `cbdaoLogo.webp` `722f2c14…85ca69`, `cbdaoIcon.webp` `e0790f7a…7755bd`). Each is placed whole, in its own proportions, at less than its pixel size.
- **Decided** (Darlington, 20 November 2026, decision 26): the logos "look great". Intersect's blue `Logo.png` on the light theme stays as drawn. For the record: the site serves the file, but none of the 25 pages read links to it; the header uses the white file.
- **For the build:** ship the same files, give the image an empty `alt` when the name stands beside it, and keep the name as text. **Recommended before launch:** ask Intersect and Cardano Builder DAO for a vector file each; a 135 × 47 px bitmap is soft on a high-density screen at this size. Not a blocker for the design.

### 4.5 A cycle has a start date and an end date

Decided by Darlington, 21 November 2026, asked whether a cycle without dates can be open or closed: "it should not be possible to add a cycle without dates" (decision 31).

1. **A start date and an end date are required on every cycle record.** The data layer refuses a cycle without both, and so does every path that adds one: the seed, a migration, and any admin screen built later.
2. So the earlier question, whether a cycle without dates can be "open" or "closed", does not arise: there is no such cycle.
3. **A date is not invented.** Where a group has published no date for a cycle, the cycle cannot be added until a date is supplied.
4. **Which date to use**, decided by Darlington, 21 November 2026: "Research the dates, if you can't find it we can leave that to the implementation work later" (decision 37). A date is used only where a source of the group itself states it, to the day. Where a source gives only months, or nothing, no day is derived from it: the date is **to be set at implementation (check: builder)**, and the cycle is not seeded until it is.

What the groups' own sources state for each real cycle. The six cycles that lacked a date were researched again on 21 November 2026 (the groups' pages, their repositories and the anchors of their governance actions; every source in this table was read that day). Dates of the chain are given for the builder and are not a group's statement of when its cycle starts or ends.

| Group, cycle | Start date | End date | Source, in its words | What else is known |
| --- | --- | --- | --- | --- |
| Intersect, 2025 Cardano Budget | **1 April 2025** | **5 May 2025** | The Budget Info Action `e14de8d9…#0`, in its anchor: "Between 1 April – 5 May 2025, the Cardano Budget Committee at Intersect accepted funding requests through two streams"; "a final Ekklesia “temperature-check” poll that closed at 23:59 UTC on 5 May 2025" | Intersect's [archived process page](https://docs.intersectmbo.org/intersect-knowledge-base/archive/cardano-budget-archive/cardano-budget-submission/cardano-budget-process) says submissions ran "Throughout March and up until April 24th" and that proposals were shown in GovTool "Since 1st April". It names no day in March and is marked "archived. It's content might be outdated"; the anchor is the later record, is on chain, and states both days, so its dates are used |
| Intersect, Cardano Budget 2026 | 16 April 2026 | 12 June 2026 or 19 June 2026 **(check: builder)** | Intersect's timeline: submissions opened 16 April 2026; the DRep poll closed 12 June 2026; audited results 19 June 2026 | Not one of the six. Which of the last two is the end date is the builder's check, as before |
| Amaru, Amaru Treasury Withdrawal 2025 | **To be set at implementation (check: builder)** | **31 December 2025** | End: the treasury contract's documentation, "For the first Amaru withdrawal, the `expiration` date is set to the _31st of December 2025, 23:59:59_" ([amaru-treasury, docs/treasury.md](https://github.com/pragma-org/amaru-treasury/blob/main/docs/treasury.md)); the withdrawal's anchor gives each scope its budget "until end of 2025". Start: the Info action says only "the second half of 2025", which names no day | No submission window. On chain: Info action submitted 6 May 2025; withdrawal submitted 25 June 2025 and enacted in epoch 571 (18 July 2025) |
| Amaru, Amaru Treasury Withdrawal 2026 | **To be set at implementation (check: builder)** | **31 December 2026** | End: the withdrawal's anchor, "the smart contract enforces leftovers to be sent back to the treasury after the budget ends (31st December 2026)"; the contract's configuration, "Expiration time … Currently set to 31st Dec 2026, 23:59:59 GMT" ([amaru-treasury, aiken.toml](https://github.com/pragma-org/amaru-treasury/blob/main/aiken.toml)). Start: "This proposal spans over 12 months, from January to December 2026", a month and no day | No submission window. On chain: withdrawal submitted 23 February 2026 and enacted in epoch 621 (25 March 2026) |
| Cardano Builder DAO, Round 1 | **To be set at implementation (check: builder)** | **To be set at implementation (check: builder)** | Months only, on [buildingoncardano.io](https://buildingoncardano.io/): "Initial Membership Cohort Approval (July 2025)", "Semi-Annual Funding Polls (August 2025)", "Treasury Withdrawal & Funding Distribution 1 (September 2025)" | The distribution transaction the site links, `d26820ad…`, is dated 29 September 2025 on chain. The lump-sum withdrawal was enacted 17 August 2025 |
| Cardano Builder DAO, Round 2 | **To be set at implementation (check: builder)** | **To be set at implementation (check: builder)** | Months only, on the same page: "Additional Membership Cohort Approval (January 2026)", "Semi-Annual Funding Polls (February 2026)", "Treasury Withdrawal & Funding Distribution 2 (March 2026)" | The distribution transaction the site links, `9bc4d9ea…`, is dated 18 March 2026 on chain. The page also gives "Sunset DAO (July 2026)" |
| AlphaGrowth, Cardano PRIME | **To be set at implementation (check: builder)** | **To be set at implementation (check: builder)** | No date. The programme page and the withdrawal's anchor say "a 12-month … program", with phases in programme months ("Months 1–2", "Months 2–4", "Months 5–12") and no calendar date for month 1. The page is dated "June 2026" | On chain: withdrawal submitted 9 July 2026 and enacted 17 August 2026; the last milestone of its contract matures 29 August 2027. Not found: an announcement of the day the programme began (AlphaGrowth's blog and programme page) |

- **Found: four dates.** Intersect 2025's start and end, and the end of each of Amaru's two cycles. **Not found: eight**, the start of Amaru's two cycles and both dates of Cardano Builder DAO's two rounds and of AlphaGrowth's programme.
- **Amaru's end dates are the end of the budget, not of a submission window.** PRAGMA and Amaru publish no window; the day the budget ends is the only day their sources state. Intersect's dates are the window in which requests were taken and polled. The cycle record holds one start and one end and does not say which kind they are; if the page needs to say so in words, that is the builder's to raise.
- **Looked at and not used:** the Clarity portal of Cardano Builder DAO, which holds each of its governance actions, did not render without a browser and was not read; a builder with the portal open may find the days of the polls there.

Two more records of the research have no dates and are not drawn as cycles: Intersect's withdrawals "administered outside the annual budget process" (a label of the research, 26 actions submitted one by one) and Cardano Builder DAO's second withdrawal request, which was not funded. Under this rule neither can be added as a cycle as it stands.

## 5. Navigation: the Proposals menu and the footer

This ticket carries the navigation change (decision 2, section 16.2).

- **Header, from 1024 px.** The home icon before the first item stays as spec 03 has it. "Proposals" becomes a menu, with a chevron like Learn: **Off chain** (this page) and **On chain** (governance actions, #361). The current page is ticked in the menu and "Proposals" stays marked as the current section on both.
- **Below 1024 px** (drawn at 375 and 768 px, light and dark: `Proposals: navigation menu open`). The menu lists the **top navigation items first**: DReps, Proposals (opened to Off chain and On chain as indented rows), Analytics, Pulse, Learn. **Below them, and visibly secondary**, under the small label "More on 1694.io", come the footer-only links MBOs & Groups and Cardano Entities: smaller, regular weight, secondary colour, no rules between them. They are 44 px targets all the same. Spec 03 puts Home first in this menu (its section 4.0, item 3): the row, with the home icon and the text "Home", is drawn above DReps on these boards since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)).
- **Footer.** Explore gains **Off-chain proposals** and **On-chain actions** as links of their own, in place of the single "Proposals", and two links that exist **only in the footer**: **MBOs & Groups** (#362) and **Cardano Entities** (#364). Since revision 1693 Explore also carries **Notes** (spec 03, section 4.2; spec 08, section 3.1) and reads, in order: DReps, Off-chain proposals, On-chain actions, Analytics, Pulse, About DReps, CIP-1694, Notes, MBOs & Groups, Cardano Entities. The footer's wording for the first two is **"Off-chain proposals"** and **"On-chain actions"**, as drawn (confirmed by Darlington, 20 November 2026). The header menu keeps "Off chain" and "On chain", because there they stand under the word Proposals.
- **Breadcrumb.** Home / Proposals / Off chain. "Proposals" is a level with no page of its own and is plain text.
- MBOs & Groups and Cardano Entities remain **labelled placeholders** that say which ticket designs them. On chain and the page of one governance action are designed in [spec 14](14-governance-actions.md): their placeholders on pages 12, 18 and 19 have been replaced. The translated boards on page 19 have no prototype interactions.

**Drawn on every page of the design file since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)).** Until then the new header, footer and mobile menu were on page 18 and on the budget boards of the prototype only. The whole-file pass that section 16.4 owed is done: every Header variant draws the Proposals menu's chevron from 1024 px and every Footer variant draws the 2.0 links, so no copy in the file is without them. The copies were **not swapped** to the variants named below: the older variants would have been left with no copy, and the writer does not delete components. Each older variant and its newer pair now draw the same thing, and removing the duplicates is owed to a library pass (spec 03, sections 4.2 and 11.2). The board `Navigation: today and with the Proposals menu` keeps its name and now reads "On every page: the Proposals menu closed, then open". In the library the new forms are variants of the existing Header and Footer components: Header `current` takes the values "second, Proposals menu" and "none, Proposals menu" and `dropdown` the value "proposals"; Footer `width` takes "…, 2.0 links".

## 6. Proposals list

### 6.1 Regions, in order

1. Breadcrumb, title "Budget proposals", one sentence of introduction.
2. The **group card** (section 4.3).
3. The **mandate action**, in short (section 8.1). A cycle with no mandate action shows nothing here: no empty card.
4. The **four summary cards** (section 6.2).
5. **Cycle figures**: the charts the record supports (section 7). Open from 768 px; below 768 px closed behind "Show the cycle figures" so the list is reached sooner.
6. Toolbar: search by name, sort, the filter "On chain" (linked to an action, or not), then the group's own filters.
7. The count and **Download CSV**. For Intersect's 2025 cycle the count says how many proposals have an on-chain record and, in a second line, how many of those submitted did not reach the chain and are not imported yet.
8. Cards, twelve a page (section 6.3).
9. Pager.

The summary cards and the cycle figures describe the **cycle**. They do not follow the search and filters; the count does. (The first pass had four figures that followed the filters; they are replaced.)

### 6.2 The four summary cards

Confirmed by Darlington (decision 5). **The cards describe the whole cycle and do not follow the search and filters** (confirmed 20 November 2026, as drawn). Three sets, because an open cycle has no chain record yet and a lump-sum group has no governance per proposal. Each card has a label, one figure, a sentence, and where it helps a bar with a legend in the order of the bar. Where the group publishes a figure of its own for the card's metric, the card shows the figure per source instead of one figure (section 6.2a).

| | Open cycle, per-proposal group | Closed cycle, per-proposal group | Lump-sum group |
| --- | --- | --- | --- |
| 1 | **Proposals submitted**, and ada requested | **Reached the chain**: X of Y proposals became governance actions | **Lump sum received**, with the governance action's date and its vote per voting body |
| 2 | **Step now** on the group's own step list, and time left | **Governance outcome**: enacted, not ratified, in voting | **Awards made**, of applications |
| 3 | **Poll so far**: proposals above the threshold | **Awarded and distributed**: paid, scheduled, paused, cancelled, and what is in no matched contract | **Distributed, of the lump sum** |
| 4 | **Requested against the limit** in force | **Returned to treasury** | **Returned to treasury** |

Real figures on the boards, read 19 November 2026:

| Group, cycle | Card 1 | Card 2 | Card 3 | Card 4 |
| --- | --- | --- | --- | --- |
| Intersect, 2025 Cardano Budget | 39 of 194 | 37 enacted, 2 not ratified, 0 in voting | ₳ 215.56M paid to vendors of ₳ 270.53M awarded; scheduled 0.99M, paused 14.30M, cancelled 28.02M, in no matched contract 11.66M | ₳ 23,063,600 in 2 transactions |
| Amaru, Amaru Treasury Withdrawal 2025 | 1 of 1 | 1 enacted | ₳ 1,500,000 awarded; paid out **not published**; returned 920,400, still at the scope addresses 122 | ₳ 920,400 in 5 transactions |
| Cardano Builder DAO, Round 1 (the chain's figures; the group's own are in section 16.2b) | ₳ 12,000,000, enacted 17 August 2025; DReps 71.4% yes, committee 7 of 7 | 20 payments in the Round 1 transaction | ₳ 5,541,336 in Round 1; Round 2 ₳ 5,682,679; ₳ 775,985 in neither round | ₳ 0 in the two distribution transactions |
| AlphaGrowth, Cardano PRIME | ₳ 120,000,000, enacted 17 August 2026; DReps 80.1% yes, committee 6 of 7 | **not published** | ₳ 118.80M released to the programme; what reached recipients **not published** | ₳ 0 from the Intersect treasury contract |

Rules:

- **Cardano Builder DAO's own figures do not agree with the chain.** The row above is the chain's. The cards show both, each with its source (decided 20 November 2026; sections 6.2a and 16.2b). Its cards are titled "Lump sum received", "Awards made in Round 1", "Distributed in Round 1" and "Returned to treasury".
- **Proposed exception, not an approved decision (#567, 13 December 2026).** MR !1145 proposes the following change to sections 6.2 and 8 and acceptance criteria 6 and 13. The spec owner has not approved it; the prior always-numeric acceptance criterion remains unresolved until that decision. The tests in this MR describe the existing behavior, not acceptance approval.
- **Returned to treasury shows a number from the scoped scan (proposed).** It is 0 only when the scan establishes no returns for that record, and the card says what was scanned ("None in the two distribution transactions. Other transactions of the DAO were not scanned"). For [Intersect Cardano Budget 2026](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/567), the cycle has its own treasury contract, and every transaction of it is read from the chain. Its return is what that contract gave back, so a zero there is measured ([spec 864](../864-treasury-tracking.md#what-the-api-serves)). While the contract cannot be read, the card is unavailable with its reason, never a zero or the total of another cycle's contract.
- **A figure that is not public is never a zero** (section 10).
- The open-cycle cards are drawn with sample data. Cards 1 to 3 depend on the group's submission and polling tool; card 4 needs the limit in force, which is free text on chain and has to be curated.
- Loading shows skeletons in the four cards; a failed source shows "—" in each, never a stale number.

### 6.2a Figures by source: the chain and a group's own report

Decided by Darlington on 20 November 2026 for Cardano Builder DAO ("lets go with Version A for the builder dao figures", decision 25). **The rule is general: it holds for every group and every metric, not for Cardano Builder DAO only.**

1. **Where a group publishes its own figure for a metric and it is shown beside the chain figure, each figure is labelled with its source and the date it was read.** As drawn: "On chain · read 19 November 2026" and "Cardano Builder DAO's own report · read 19 November 2026". A figure from a second place of the group's is named for that place ("Cardano Builder DAO's KPI dashboard · read …"). The date is the date 1694.io read the source, not the date of the figure.
2. **The chain figure is the primary one.** It comes first. In a summary card it is the large figure and the group's own is one size smaller; the card's bar and legend are drawn from the chain. Sorting, totals and the download use the chain figure.
3. **A difference is stated in words, not by colour alone.** One short line under the two figures, in the text colour and in bold: "The two differ by ₳ 1." Where both agree and that is worth saying, the line says so ("Both say 20"). Where two of the group's own places disagree with each other, the line says that as well ("These do not agree, and the group's pages do not explain why"). No red or green, no icon that stands alone.
4. **Where the group publishes none, only the chain figure shows.** A group with no figures of its own (Intersect, Amaru and AlphaGrowth today) keeps the cards of section 6.2: one figure, no source rows, no empty row for the group.
5. **A group that does report figures, but none that 1694.io holds for this metric,** has the row with the words **"No figure from the group"** (decided by Darlington, 21 November 2026, asked whether to keep this wording: "Yes, keep it"; decision 29). The boards said "No figure in the research" until revision 1693: that was board-only text, not a visitor's wording, and it is corrected ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)). No text a visitor reads on page 18 or on the budget boards of page 12 says "the research". Never a zero, never a dash, never a guess. This is different from the "Not published" stub of section 10, which stands for a figure that exists and that nobody has published.
6. **A quoted figure stays a quotation.** Where the group's figure is a phrase and not a number ("11.1 M ADA across 34 proposals"), it is shown in quotation marks as the group wrote it, and is not converted.
7. **A figure that only the group can know is marked as the group's own** in the sentence beside it (voting members, funding requests, participation), since there is no chain figure to set beside it.

Where it is drawn, for Cardano Builder DAO (figures in section 16.2b):

| Place | What it shows |
| --- | --- |
| The four summary cards | Per card: the chain figure with its sentence, then the group's own figure or "No figure from the group", then the line where they differ or agree |
| Cycle figures | The two charts, then a row of three cards headed "Paid to members: the chain and the group's own report": Round 1, Round 2 and both rounds, one line per source. In one card every figure stands at the right of its source, or every figure stands under its source; the two arrangements are not mixed |
| Award cards on the list | One figure each, the chain's. A line above the cards says so: **"The amount on each card is read from the chain. The group publishes no figure for a single award, so each card shows one figure."** (decided by Darlington, 21 November 2026: decision 41, section 16.3a). The boards said "The research has no figure from the group for a single award" until revision 1693, where the line was redrawn as decided. Two more sentences that named the research were reworded in the same pass: "The group publishes no figure for a single award." and "It publishes no amount for Round 2." (section 16.3b, decision 48). The second sentence stands only while 1694.io holds no figure of the group for a single award. Once it holds one, the sentence is removed and the card shows both figures, each with its source, under rules 1 to 3 |
| Proposal page, "Awarded and distributed" | The award's bar, then this award, Round 1, Round 2 and both rounds, each per source |
| Proposal page, "DAO member vote" | Voting members 38, requesting 27, funded 20, participation 83%, with the sentence that the first, second and fourth are the DAO's own figures |
| "Where this comes from" | A row "Round totals" (the two distribution transactions) and a row "The group's own figures": its website, its KPI dashboard and the track record written into its second withdrawal request, with the read date |

For the build: the group record carries, per metric, zero or more reported figures, each with the source's name, its URL, the value as published and the date read. The label keeps the date read on one line (no-break spaces), so the year is never left alone on a line. The accessible name of a figure includes its source: "On chain, read 19 November 2026: 5,541,336 ada".

### 6.3 The proposal card

Decision 6: the status follows the group's own funding steps, and the card says whether it is linked to an on-chain action.

- **Status badge:** the furthest of the group's steps the proposal reached, in the group's words: "Milestone payments in progress", "Contract completed", "Closed with cancellations", "Not ratified", "Funded".
- **On-chain line**, with a link icon: "On chain · Treasury withdrawal · Enacted" with the short action id and the DRep yes share; or "Not on chain" in secondary text with another icon. The two differ by icon and by words, not by colour. Where the proposal is on chain the line is the card's one link to the action and follows the rule for a one-link place (section 8.3). An award of a lump-sum group reads "On chain through the group's lump-sum action. Paid in the Round 1 transaction, 29 September 2025."
- Title (the proposer's words, two lines), vendor where the contract names one, amount requested.
- **Paid of awarded** as a bar with the two amounts written out, where the group's payments are public; the stub of section 10 where they are not; "Nothing was awarded" where the action was not ratified.
- **Only where the mechanism is a DRep poll, and the poll's result is held:** the poll bar with Yes and No shares, the number of DReps who responded, "poll open", "You responded".
- View proposal. The whole card and the link open the proposal.
- An award of Cardano Builder DAO shows the recipient's address, the amount, and the stub for the recipient's name.

AlphaGrowth has published no awards. Its list is one panel that says so, carries the stub, and links to the programme's own record. **Decided for now** (Darlington, 21 November 2026, asked whether AlphaGrowth shows one entry, the programme itself: "This is fine for now, we will revisit how to get data when that information exists."; decision 33). It is revisited when AlphaGrowth publishes awards or payments: how that data is read is decided then. **Since 27 December 2026** the Cardano PRIME grants are imported, so AlphaGrowth lists them as grant cards. The panel remains for a group with no records.

### 6.4 States

| State (board family) | What the reader sees | Data on the board |
| --- | --- | --- |
| `Proposals` | Intersect, 2025 Cardano Budget, closed | Real |
| `Proposals: Amaru` (`Proposals: PRAGMA` until revision 1693), `Proposals: Cardano Builder DAO`, `Proposals: AlphaGrowth` | The same page for each group | Real |
| `Proposals: group menu open` | The four groups | Real |
| `Proposals: Amaru, cycle menu open` (`Proposals: PRAGMA, cycle menu open` until revision 1693) | Cycle labels that are not years | Real |
| `Proposals: cycle menu open` | Intersect's cycles, with the sample open cycle | Mixed |
| `Proposals: navigation menu open` | The Proposals menu; below 1024 px the menu sheet | Real |
| `Proposals: another governance action view chosen` | GovTool chosen: the second link beside "View the action", and the cards' one link going to the chosen site (section 8.3). Since revision 1693 the on-chain line of each card is a hotspot to the chosen site | Real |
| `Proposals: cycle figures open` | Below 768 px, the figures opened | Real |
| `Proposals: Cardano Builder DAO, cycle figures open` | Below 768 px, the figures of a group with figures of its own opened: the two charts and the three by-source cards (section 6.2a). "Show the cycle figures" on the group's 375 px list leads here | Real |
| `Proposals: unknown group in the address` | Section 3, rule 5 | Real |
| `Proposals: unknown cycle in the address` (revision 1693) | Section 3, rule 6: Intersect's list with the notice "Intersect has no cycle “round-1”" | Real |
| `Proposals: filter dropped from the address` (revision 1693) | Section 3, rule 7: Cardano Builder DAO's list with the notice "The Category filter was removed" | Real |
| `Proposals: AdaStat chosen as the governance action view` (revision 1693) | "View the action", then "Open on AdaStat ↗"; each card's on-chain line ends "· AdaStat ↗" and carries no 1694.io link (section 8.3) | Real |
| `Proposals: mandate action in voting` (revision 1693) | An open cycle whose mandate action is still in voting, with the GovTool call to action on the mandate card (section 8.3) | Sample: the cycle, the mandate action, its ids and its tally are invented |
| `Proposals: open cycle`, `signed in as a DRep`, `stale data`, `cycle with no records yet` | An open cycle: open badge, the four open-cycle cards, no mandate card, poll on the cards | Sample |
| `Proposals: search results`, `filters applied`, `filters open`, `sort open`, `first load`, `loading the next page`, `no matches`, `source unavailable`, `preparing the download`, `closed cycle, snapshot pending` | The interaction states of the first pass, on Intersect's closed cycle | Mixed: real cycle figures, sample proposal cards |

**In the other five languages** (revision 1722, page `19 Budget proposals: languages`): `Proposals: Amaru`, `Proposals: Cardano Builder DAO`, `Proposals: AlphaGrowth` and `Proposals: navigation menu open` are drawn in German, Swahili, Vietnamese, Japanese and Simplified Chinese, at 1280 and 375 px in the light theme. `Proposals` itself has its translated boards on page 18 (section 19.1). Every translation is an unreviewed draft.

The ids of the families added or renamed at revision 1693, and of the 25 translated families of page 19, are in section 19.1. The proposal-page families added then (`Proposal: on chain, AdaStat chosen as the governance action view`, `Proposal: mandate action in voting`, `Proposal: on chain, stablecoin contract (sample figures)`, `Proposal: on chain, Intersect, poll shares imported (sample figures)`, and the five image and Markdown families of the comment box) are described in sections 8.3, 8.4, 9 and 14.2.

### 6.5 When a cycle's data is called stale

Decided by Darlington, 21 November 2026, asked about the stale threshold for an open cycle's data: "stale threshold should be a manual flip for off chain data. Only make sense when we can compare staleness with onchain information" (decision 32).

1. **No age threshold.** Data is never called stale because of its age alone. The fixed threshold of today's code (finding S7) is removed and no other number of days replaces it.
2. **Off-chain data: a flag set by hand.** For what is read from a group's own tool or documents, "stale" is a flag on the cycle record in the curated data (section 4.2). A person sets it and clears it; nothing sets it automatically. Who sets it, and by what mechanism (an edit to the curated data and a re-run of the seed, or an admin control), is **(check: builder)**.
3. **Automatic only against the chain.** A stale state is set automatically only for a figure that can be compared with on-chain information, and it is the comparison that sets it, not time passed. Which figures can be compared, and with which on-chain record, is for the build to list **(check: builder)**.
4. **Open cycles only.** Unchanged from the first review (section 16.1, item 2): a closed cycle says its record is final and is never called stale, flag or no flag (section 13, rule 5).
5. The warning itself is as drawn (`Proposals: stale data`, `Proposal: stale data`): the date of the newest record and the source.
6. **Treasury contract figures are separate** (added 27 December 2026, #864). They are on-chain figures and keep changing after a cycle closes, so rules 1 and 4 do not cover them. They are stale, on an open or a closed cycle, once they have not been checked against the chain for an hour: [On-chain treasury tracking, freshness](../864-treasury-tracking.md#freshness).

## 7. Cycle figures: charts

Each chart answers one question, writes its numbers beside the marks, and has **"Show as a table"**, which gives the same data as a table. Parts of a bar differ by fill and outline as well as by colour (solid, grey, outlined, light, ringed), and the legend lists them in the order of the bar.

| Chart | Question | Drawn with real data for | Data it needs |
| --- | --- | --- | --- |
| On chain versus not | How many proposals became governance actions | Intersect 2025 (39 of 194), as summary card 1 | Count of off-chain proposals; count of linked actions |
| Through the group's steps | Where proposals dropped out | Intersect 2025: 194 submitted, 40 passed the poll, 39 in the Budget Info Action, 39 withdrawals submitted, 37 enacted. Cardano Builder DAO Round 1: 38 voting members, 27 requesting, 20 funded | A count at each step |
| Awarded versus distributed | How much of what was withdrawn has been paid | Intersect 2025 per cycle (card 3) and per proposal; Cardano Builder DAO per round | Enacted withdrawal amounts; milestone states per vendor contract, or the distribution transactions |
| Vote per voting body | How DReps, the Constitutional Committee and stake pools voted | Every mandate action and every on-chain proposal | The tally per action |
| Withdrawals over time | When money moved | Intersect 2025, ada withdrawn by vendors per month, August 2025 to November 2026, ₳ 215.56M in sixteen months; Cardano Builder DAO, two rounds | Time and amount of each milestone withdrawal |
| Returned to treasury | How much came back | Intersect (per cycle), Amaru (per withdrawal), 0 for the two lump-sum groups | Transactions that carry a treasury donation and spend from the group's addresses |
| By scope of work | Where a split withdrawal went | Amaru: five scopes, awarded and returned | The withdrawal's addresses and their returns |
| Releases, and planned split | What has left the contract; what the group said it would spend on | AlphaGrowth: three milestones; the split it proposed in June 2026, marked as reported, with "Actual spending is not published" | The vendor contract; the group's proposal |

Wording rules:

- Say **"voting body"**, not "voting group": DReps, the Constitutional Committee, stake pools. "Group" means the funding group everywhere in this document.
- **The stake pool bar is shown only where stake pools vote on that type of action.** They vote on Info actions and not on treasury withdrawals; a withdrawal's tally says so in a sentence instead of showing an empty bar.
- Shares are of active stake as the ledger counts them: **stake that did not vote counts as No**. The tally says so, and gives the votes cast as numbers.
- Monthly columns carry their figure above each column in millions of ada; below 480 px of card width the same data is a list of rows.
- A chart with no data for a group is left out, not drawn empty.
- **A chart is drawn from the chain's figures.** Where the group publishes figures of its own for what a chart shows, they follow the charts as cards by source (section 6.2a), not as a second set of bars.

## 8. The mandate action and the on-chain cards

### 8.1 Mandate action, in short, on the list

Decision 7. The mandate action is the on-chain Info or Treasury action that gave the group its mandate or its funds for the selected cycle. On the list it is one card (`card / mandate action`): the label "Mandate action", the type and status badges, the action's title as written on chain, its short id, one line with the vote of each voting body, one line of meaning ("An info action is not enacted. The vote is a signal." or "Enacted in epoch 577 · ₳ 12,000,000 withdrawn"), and **View the action**.

### 8.2 Mandate action, in full, on the proposal page

The same component, expanded (`Mandate action` in the side column): badges, title and id, the **tally of each voting body against its threshold** as spec 07 draws it (a sentence first, the bar second, the threshold marked), the sentence about stake that did not vote, the epochs and dates of submission and of the end, the amount withdrawn where there is one, and **View the action**. It reuses the governance reference card and the tally rules of spec 07, sections 7.1 to 7.3; nothing about the tally is new here.

**No mandate action: nothing is shown.** The sample open cycle has none on the `open cycle` boards, and neither its list nor its proposals carry the card there. The two families `Proposals: mandate action in voting` and `Proposal: mandate action in voting` (revision 1693) show the sample open cycle with an invented mandate action that is still in voting (section 8.3).

### 8.3 The link rule for governance actions

Darlington, 19 November 2026: "When the user selects our view, we only show our link. If they select either of the two, we show both our link (first), then their select pages that shows link."

The reader has a preference, **governance action view**: 1694.io (default), GovTool or AdaStat. It is a site preference and belongs to spec 04; the setting is shown in Preferences now (spec 04, section 15.10, amended in !541, not here). Until the 1694.io governance action page of #361 exists, that section's rule applies: no link to 1694.io is shown and the external links stand in. The boards here draw the state after that page exists.

| Preference | Where there is room for two links | Where there is room for one |
| --- | --- | --- |
| 1694.io | **View the action** only, to `/cardano-governance-actions/{governance action id}` | The 1694.io link |
| GovTool or AdaStat | **View the action** first, then "Open on GovTool ↗" or "Open on AdaStat ↗" | **The chosen site's link only** (GovTool ↗ or AdaStat ↗) |

A place with room for one link follows the reader's selection; it is not always ours (tickets #324 and #361 are the record). The one-link place on these pages is the on-chain line of a proposal card: "On chain · Treasury withdrawal · Enacted →" by default, "… · GovTool ↗" when GovTool is chosen. Confirmed by Darlington on 20 November 2026: the proposal card is a one-link place and follows the reader's chosen view.

Drawn: the default on every board; GovTool chosen, with both forms of the rule, on `Proposals: another governance action view chosen` and `Proposal: on chain, another governance action view chosen`; **AdaStat chosen**, with both forms, on `Proposals: AdaStat chosen as the governance action view` and `Proposal: on chain, AdaStat chosen as the governance action view`, since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)).

- **AdaStat chosen.** Every proposal card's on-chain line ends "· AdaStat ↗" and carries no 1694.io link. The mandate card and the proposal page it opens carry both: "View the action" first, then "Open on AdaStat ↗". The AdaStat address on the boards is built from the transaction hash and the index written as two hexadecimal digits; that form is to confirm at build (section 16.3, item 32).
- **GovTool chosen**, changed at revision 1693: the card's on-chain line is a hotspot to the chosen site, and "Open on GovTool ↗" in the proposal header opens the proposal's own action.

**Things only GovTool can do** (voting on an action, submitting one) link to GovTool as a branded, prominent call to action, as spec 07's handoff does. Nothing in the real record of these two pages is of that kind: no real cycle had a mandate action in voting on 19 November 2026. **A mandate action that is still in voting is of that kind, and its call to action is drawn** since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)), with sample data, on `Proposals: mandate action in voting` and `Proposal: mandate action in voting`. This replaces the earlier statement of this section that no GovTool call to action is drawn on these pages.

| Part of the call to action, on the mandate card | As drawn |
| --- | --- |
| Mark and title | GovTool's mark, and "Voting happens on GovTool" |
| One sentence | "This action is open for voting. DReps cast their votes on GovTool; 1694.io shows the tally and does not take votes." |
| Button | "Vote on GovTool ↗", the secondary variant, with the caption "Opens gov.tools in a new tab" |
| Below it | "View the action", which follows the reader's governance action view as everywhere else |

The cycle, the mandate action, its ids and its tally on those boards are invented, and each board's design note says so. The wording is the pass's (section 16.3b, decision 49). The call to action on the governance action page itself belongs to #361.

### 8.4 The proposal page of an on-chain proposal

Decision 8. One board family per group: `Proposal: on chain, Intersect`, `Proposal: on chain, Amaru` (`Proposal: on chain, PRAGMA` until revision 1693), `Proposal: award, Cardano Builder DAO`, `Proposal: programme, AlphaGrowth`. Added at revision 1693: `Proposal: on chain, stablecoin contract (sample figures)`, `Proposal: on chain, Intersect, poll shares imported (sample figures)`, `Proposal: on chain, AdaStat chosen as the governance action view` and `Proposal: mandate action in voting`.

1. **Breadcrumb:** Home / Proposals / Off chain / the group / the title. **Badges:** group, cycle, status. Title as written on chain. One line: vendor and vendor contract, or who administers the funds. **View the action** (section 8.3) and Copy link.
2. **Three facts:** requested, awarded, paid. A fact that is not public is the stub.
3. **Funding steps:** the group's own steps in order, each marked on chain, off chain or DAO contract, with how far this proposal got: reached, at this step, not reached. A line says whose words the step names are.
4. **On-chain identity:** the governance action id as transaction hash and index; the CIP-129 id; the action type; the metadata anchor and its hash; each withdrawal address with its amount and whether it is a script address; the deposit. Each id has a copy button and is never cut: long values break into equal lines. An award of a lump-sum group has no action of its own: the card says so and gives the recipient address, the distribution transaction and the group's lump-sum action.
5. **Governance outcome:** type and outcome badges; the epochs and dates of submission, ratification and enactment; the tally per voting body with thresholds (67% of DRep stake, two thirds of the committee for a withdrawal); the votes cast as numbers.
6. **Awarded and distributed:** a bar and legend with paid, scheduled, paused, cancelled and what is in no matched contract; the contract it was read from; and the sentence that the link from the action to the contract was matched, not stated by either source. For a group that publishes figures of its own, the award and the round totals follow, each per source (section 6.2a).
7. **Returned to treasury.** See the rules below.
8. **Side column:** the decision widget (section 9), the mandate action in full, "Where this comes from" with the read date.

Rules:

- **Stablecoin milestones.** Where a vendor contract pays in a stablecoin, "awarded in ada, paid in ada" does not hold. Progress is then shown as **milestones completed** (3 of 12), and the amounts are in the milestone list. The rule is stated on the Intersect board, and a board with a stablecoin contract is drawn since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): `Proposal: on chain, stablecoin contract (sample figures)`. It shows "Milestones completed", 3 of 12, a milestone list of twelve rows with each amount in USDM, and the sentence "This contract pays in USDM, a stablecoin, so there is no “paid in ada” figure. Progress is the number of milestones completed, and each milestone's amount is in the list below." The research dataset holds no milestone counts for those contracts, so its figures are sample figures, labelled as sample in the board's name and in its design note, which says what is real (the group, the cycle and the mandate action) and what is invented (the proposal, its governance action and ids, the vendor, the contract, the milestone count and every milestone amount); real counts replace them only when a real contract's counts are supplied (decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); section 16.3b, decision 44).
- **Returns on a single Intersect proposal read "Not attributable to one proposal".** Intersect sweeps returns from one contract shared by every proposal it administers, so the chain does not say which proposal a return came from; the card gives the cycle's figure when available instead (section 6.2). **A true 0** is shown only where the chain shows none for that record (the two lump-sum groups), and the card says what was scanned. PRAGMA's return is measured per withdrawal: ₳ 920,400.
- The body of an off-chain proposal (problem statement, benefit, cost breakdown, supporting links, comments) is the first pass's design and stays as drawn on the sample boards (section 11). It is shown where the group's tool provides it; no real off-chain proposal text was imported, so the real boards do not carry it.

## 9. The decision widget, matched to the group

Decision 4. The first card of the side column says how this group decided, in one form per mechanism. It is defined per group, as data.

| Group | Title | What it shows |
| --- | --- | --- |
| Intersect | **DRep poll** | The poll as drawn in section 12. On the real 2025 board: "Passed the poll", how many proposals were in the poll and how many passed, when it closed, the responding stake; the Yes and No shares of this proposal are marked "Not imported yet", because the poll ran on Intersect's own tool and its result per proposal was not read. The card with the shares filled in is drawn since revision 1693 on `Proposal: on chain, Intersect, poll shares imported (sample figures)`: Yes 71.3%, No 28.7%, with "Shares are by voting power, not by head count." The two shares are sample figures and the board's design note says so; no result per proposal has been imported |
| Amaru | **How Amaru decided** (drawn so since revision 1693; "How PRAGMA's project decided" until then) | A statement: no poll and no application window; the Amaru maintainer committee wrote the budget and administers the funds; how a payment is approved. PRAGMA's five members are named, as the organisation Amaru sits under |
| Cardano Builder DAO | **DAO member vote** | One member, one vote; 51% of all members to release a round. Voting members, members requesting funds, funded, participation, with a line that says which figures are the DAO's own. Votes for one award: not published. A link to the vote on the DAO's portal |
| AlphaGrowth | **Operating Group decision** | Who decides and how; "Decisions so far: not published" |

**Poll-only things appear only where the mechanism is a DRep poll:** the response card, Review response, change and withdraw, the eighteen dialogs, "responses by DRep", DRep eligibility, the poll bar and "poll open" on list cards, "You responded", and any poll figure, sort choice or filter. A group with no mechanism, or with nothing public about it, shows a statement of how it decides. Never an empty card.

## 10. A figure that is not published

Darlington, 19 November 2026: "we can stub and show a cta for them to link their wallet for transparency".

- Where a figure exists but the organisation has not published it, the page shows an outlined badge **"Not published"** in place of the figure and the link **"Link the organisation's wallet"**. The link leads to the Entities claim flow (a placeholder here; its own ticket).
- **Never a zero, never a dash, never an estimate.** A zero means the chain shows none.
- Where the gap is ours and not theirs (a result that exists in a group's tool and was not imported) the badge reads **"Not imported yet"** and carries no wallet link.
- Drawn: paid out, for Amaru (on the boards named PRAGMA); awards, payments to recipients and decisions, for AlphaGrowth; the recipient's name and the amount asked for, on each Cardano Builder DAO award.
- The stub is one component with one sentence of explanation beside it. Its accessible name includes what is missing: "Paid out: not published".

### 10.1 What linking a wallet proves: verifying an entity's wallet (#364)

Decided by Darlington on 21 November 2026 (decision 42, section 16.3a). Asked whether an entity's wallet is verified by a message signed by the governance action's deposit return address, with an on-chain transaction as the fallback for script addresses, the statement shown being "controls the address this action's deposit returns to": **"This is good if you've confirm feasibility and safety from impersonation."**

Feasibility and safety were assessed the same day, read-only: the code at `release/2.0.0`, [CIP-8](https://cips.cardano.org/cip/CIP-0008), [CIP-30](https://cips.cardano.org/cip/CIP-0030), [CIP-1694](https://cips.cardano.org/cip/CIP-1694) and mainnet through a public chain API. **The method is DECIDED on the condition that every requirement in the table below is met. A build that drops one is not the method he approved.** This section holds the decision until the Entities spec of #364 (`17-entities.md`) is written, and moves there.

**What was found.**

| Question | Finding |
| --- | --- |
| Is the return address a stake address? | Yes, always: the ledger takes a reward account. Of the 164 governance actions on mainnet on the read date, 159 return to a key and 5 to a script, all five native signature scripts |
| Can a wallet sign a message with a stake key? | Yes. CIP-30 `signData` given a reward address signs with the stake key, and sign-in on 1694.io already does this and checks it on the server. Per wallet, and for hardware wallets, it was not tested |
| What is stored | `Proposal.returnStakeAddress`. Nothing else about the submitter |
| The seven cycles' actions | Intersect's Budget Info Action `e14de8d9…#0`, the lump-sum withdrawal of Cardano Builder DAO `8ad3d454…#26` and AlphaGrowth's `529dccaa…#0` return to keys. Amaru's three return to scripts: `bd488931…#0` and `60ed6ab4…#0` to a 4-of-5 signature script whose account is not registered today, `2f2fc253…#0` to a script of signature pairs. Intersect's 2026 actions are not listed by id in this spec and were not read one by one |
| Does the return address name the organisation behind the action? | **No.** It names where the submitter chose to have the deposit returned. The 164 actions have 45 return addresses. One key is the return address of 67 actions of five types in 21 transactions; they include all 37 actions of the transaction `8ad3d454…`, Cardano Builder DAO's lump sum among them. Whoever holds that one key passes this check for actions of many organisations |

**What a valid proof shows:** on the date shown, whoever answered held the key or keys that control the address the action's deposit returns to. **What it does not show:** who wrote or submitted the action, who was paid by it, that the entity is who it says it is, or that the same people hold the keys today. A return address can be a service's, an exchange's or a custodian's, and anyone can submit an action that names another party's address.

**Requirements.** Each is a condition of the decision.

| # | Requirement | Test |
| --- | --- | --- |
| 1 | **The statement says what was proved and no more.** Beside a link: "Controls the address this action's deposit returns to", the method ("Signed message" or "On-chain transaction") and the date. Under it: "This does not show who wrote or submitted the action." The words "verified", "owner", "submitter" and "author" are not used for a link | Render a link of each method: the statement, method and date are present; none of the four words appears in the link or its accessible name |
| 2 | **A shared address is said to be shared.** Where the address is the return address of other actions, the link says so with the count ("The same address is the return address of 66 other actions") | With the address of `8ad3d454…#26`, the link shows the count; with an address used once, the line is absent |
| 3 | **A proof gives no permission and attributes nothing.** Who may edit an entity is decided by its claim, which a person at Lido Nation approves (#364), never by a proof. A proof does not start or approve a claim, does not tie an action to an entity and does not change the entity named on a governance action page. A link to an action the public record does not already tie to the entity waits for a person at Lido Nation | A signed-in person with a valid proof and no approved claim gets no owner tab and no link. A valid proof for an action tied to another entity creates nothing public until a person approves it. The entity named on the action's page is the same before and after |
| 4 | **The challenge is issued by the server to a signed-in session whose claim is approved,** and is plain text a person can read in the wallet. It carries: the site's origin, the network, the entity's name and id, the governance action id, the stake address, a single-use nonce of at least 128 bits, the time issued and the time it expires (10 minutes for a signed message), and the sentence "Sign this only on 1694.io" | The message shown in the wallet contains each field. A request without an approved claim gets no challenge |
| 5 | **The server checks all of it.** The signature is a CIP-8 `COSE_Sign1`; the payload equals the issued message byte for byte; the public key hashes to the action's stored return credential; the `address` in the protected header is that reward address; the nonce is unused, unexpired and was issued to this session, entity and action. It is consumed on use | Change any one field of the message, the address or the key: refused. Send the same proof twice: the second is refused. Send it after expiry, from another session, or for another entity or action: refused |
| 6 | **A sign-in signature is never a proof.** The sign-in message is fixed text with no nonce (#364, "What exists today"), so a signature of it, a raw signature without the CIP-8 structure, or a signature of any other payload is refused | Submit a valid sign-in signature of the same stake key as a proof: refused |
| 7 | **A key address is never asked for a transaction.** The step is a message signature, labelled "Signature · no fee" (spec 04, section 2). Where a wallet cannot sign a message with the stake key, the same challenge is signed offline as in the login-file flow (spec 04, section 5), or no link is made | No path from a key address opens a transaction request. The state "an address that cannot sign a message" offers the offline route and no transaction |
| 8 | **A script address proves control with a transaction the ledger required the return credential to authorise:** a withdrawal from that reward account, or a certificate of that credential that needs its witness (a delegation, a deregistration, or a registration that carries a deposit). The registration certificate that needs no witness does not count. The transaction's metadata carries the challenge's nonce, the entity id and the action id, under a label the build fixes | A transaction with the right metadata that the credential did not have to authorise (a payment to an address using it, the witness-free registration) is refused. One with the witness and the wrong nonce, entity or action is refused |
| 9 | **The transaction is the entity's own.** 1694.io shows what to include and does not build, sign or submit it. It is accepted when it was included after the challenge was issued and before it expired (7 days for this method), is valid, and is deep enough not to be rolled back (depth set by the build). The page states the cost before the entity starts: the network fee, and a registration deposit that is refunded where the account is not registered | A transaction older than the challenge, later than its expiry, or not yet deep enough is not accepted. The cost line is on the page before the challenge is issued |
| 10 | **Only a native script is accepted automatically.** Its signatures cover the whole transaction, metadata included. A Plutus script can be written to let anyone withdraw, so a return credential that is a Plutus script is not accepted automatically: a person at Lido Nation reads the script first, or no link is made | With a Plutus return credential the flow ends at "a person at Lido Nation will review this" and no link is published |
| 11 | **A link can end.** Every link shows the date it was proved. The entity's owner can withdraw it. A person at Lido Nation can revoke it, and the profile's record keeps when and why (disputes, #364). A link not proved again within 12 months reads "Last confirmed" with its date, in the neutral style, until it is | Withdraw a link as the owner and revoke one as staff: each leaves the public list and the record shows it. A link 12 months old reads "Last confirmed" with the date |
| 12 | **A figure the entity supplies stays the entity's own.** A linked wallet does not turn it into a chain figure: it carries its source under section 6.2a | An entity with a linked wallet enters a figure: it renders with the entity named as its source, never as "On chain" |

**The withdrawal of requirement 8.** The ledger accepts a withdrawal only from a registered account and only for the account's whole balance; with a balance of nothing, a withdrawal of 0 is valid and still needs the credential's witness. Where the account holds rewards (a returned deposit of ₳ 100,000, for example) the withdrawal moves all of it, so a delegation certificate is the route that moves nothing. Amaru's 2025 script account is not registered today: its proof is a registration that carries the deposit, or a registration followed by a withdrawal of 0. A group of signers that submitted the action and withdrew the returned deposit, as Amaru's did, has already made transactions of this kind.

**Signing is safe for the signer's funds.** What a wallet signs under CIP-8 is a structure that begins with the text "Signature1"; a transaction is authorised by a signature of its 32-byte body hash, so a signed message cannot be replayed as a transaction. A stake key cannot spend; it withdraws rewards and delegates, and only by a transaction.

**What remains after the requirements.** CIP-30 does not bind a signed message to a website. A site that copies 1694.io can show a person a real challenge issued for someone else's entity. Requirements 3 and 4 limit what that gains: the message names the entity and the site in words the wallet shows, and a proof gives no permission. The risk left is a false line on one profile until a person at Lido Nation revokes it.

**The 12 months of requirement 11 are accepted** (decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); decision 43, section 16.3b).

**Not verified:** signing with a stake key in each wallet and on hardware wallets; a 0 withdrawal and the certificates of requirement 8 submitted on a network (taken from the ledger's rules and CIP-112's description of 0 withdrawals, not run); the fee; who controls any address named above; the deployed 1694.io service.

## 11. The off-chain proposal page (first pass, kept)

The page of a proposal as the group's tool holds it, drawn in the first pass for Intersect and kept. Its boards carry sample proposals.

1. **Breadcrumb:** Home / Proposals / Off chain / the group / the proposal's name, from 768 px (as section 8.4). **Badges:** the group, the cycle, the cycle's state, the category.
2. Title, proposer, committee, last edited, **Open on GovTool ↗**, Copy link.
3. Three facts: budget requested in ada, in US dollars at the rate the proposer used, contract type.
4. The body in a 720 px measure: problem statement, proposal benefit, cost breakdown as a table with a total, supporting links (external), who is proposing. Text is the proposer's and is shown in the language it was written in; a long address breaks rather than widening the page (`Proposal: long content`).
5. Side column from 1024 px, in this order: the response card and the **DRep poll** card (section 12), the **mandate action in full** (section 8.2) when the cycle has one, the Catalyst record, **Where this comes from**. Below 1024 px the response and poll cards come first, before the body.
6. **DRep poll card:** state badge, the question, the bar, Yes and No each with share, number of DReps and voting power, a sentence with the total, "Shares are by voting power, not by head count", the snapshot sentence of section 13, and "See each DRep’s response" (`Proposal: responses by DRep`).
7. Comments (section 14.2).

A proposal that is linked to a governance action carries the cards of section 8.4 on the same page: funding steps, on-chain identity, governance outcome, awarded and distributed, returned to treasury. On the boards the two halves are drawn on separate families, because real on-chain records and real off-chain proposal text were not both in hand for the same proposal (section 17.2).

States: `Proposal`, `open cycle`, `signed in, not a DRep`, `signed in as a DRep`, `response chosen`, `response published`, `changing your response`, `response changed`, `response withdrawn`, `closed cycle, your response`, `responses by DRep`, `no poll`, `poll results unavailable`, `closed cycle, snapshot pending`, `comment drafted`, `publishing a comment`, `comment not published`, `comment published`, `replying`, `no comments yet`, `loading`, `could not load`, `stale data` (open cycle only), `long content`.

## 12. Poll response (DRep poll only)

Everything in this section applies only under a group whose decision mechanism is a DRep poll (section 9). Today that is Intersect.

### 12.1 Responding

1. The response card shows the question and two choices, each with what it means: "Yes: include it in the next Cardano budget", "No: do not include it". Under them: where the response goes, under which DRep id, on which network, that it is public, and the voting power it counts with. **Review response** is disabled until a choice is made.
2. **`Poll response: review`**: "Publish your poll response". Rows: proposal, cycle ("Intersect · Open cycle (sample)" on the boards), your response, responding as (name and DRep id, from the server), published to (GovTool), network. Then: "This is a signed message, not a transaction: there is no fee and nothing goes on chain. While the poll is open you can change or withdraw your response. Only the latest one counts." **Publish response**, Back.
3. **`waiting for wallet`**: only when a GovTool sign-in is needed: two signatures, stake key then DRep key, shown as steps; neither is a transaction. Cancel leads to `signature declined`.
4. **`publishing`**: the same summary, no way to send twice.
5. **`published`**: what was published and where, and that it can be changed or withdrawn while the poll is open; See the poll result; Close.
6. **`not published`**: GovTool did not accept it; nothing was sent; the choice is kept; Try again.
7. **`signature declined`**, **`GovTool sign-in ended`**: recoverable, the choice is kept.
8. **`poll has closed`**: the cycle closed while the dialog was open; nothing was published; See the final result.

### 12.2 Changing or withdrawing a response

Decided by Darlington on 19 November 2026: while the poll is open, a DRep who responded can **change** the response or **withdraw** it. This replaces the first review's "a response is final" (section 16.1, item 4). The word "final" is no longer used on any open-poll state; it is used only once the poll is closed.

| State | Board family | What the DRep sees |
| --- | --- | --- |
| Responded | `Proposal: response published` | "You responded Yes", when and as which DRep, then: "While the poll is open you can change or withdraw your response. When Intersect closes the poll, the response that stands then is the one counted." **Change my response** (secondary), **Withdraw my response** (text button) |
| Changing | `Proposal: changing your response`, then `Poll response: review a change` | The response card becomes "Change your response": the current response is named, the two choices are offered with the current one labelled "Your current response", **Review change** and Cancel. The dialog is the review dialog with the title "Change your poll response", the sentence "The new response replaces your earlier one: only the latest response counts, with your voting power", and one more row, **Replaces** ("Yes, published 3 June 2027"). **Publish change**, Back |
| Changed | `Poll response: change published`, then `Proposal: response changed` | "You now respond No. It replaced your earlier response, Yes." The proposal then shows "You responded No", "Changed on … It replaced your earlier response, Yes", and the same two buttons |
| Withdrawing | `Poll response: withdraw`, `Poll response: withdrawing` | A confirmation: "Withdraw your poll response?" It says the response will be removed from GovTool, will no longer be counted, that the DRep's voting power leaves the tally, and that they can respond again while the poll is open. **Withdraw response**, **Keep my response**. Then a pending step that cannot be dismissed |
| Withdrawn | `Poll response: withdrawn`, then `Proposal: response withdrawn` | "You have no response on this poll." The proposal shows the response card again ("Respond to the poll") under a notice "Response withdrawn … You can respond again while the poll is open" |
| Declined, or not published | `Poll response: change, signature declined`, `change not published`, `not withdrawn` | Nothing changed. The earlier response **still stands and is still counted**, and the dialog says so. The new choice is kept on the page; Try again |
| Poll closed meanwhile | `Poll response: poll closed before the change`, `poll closed before the withdrawal` | "This poll has closed. Your response was not changed (or withdrawn). Your earlier response, Yes, stands and is part of the result." See the result |
| Poll closed | `Proposal: closed cycle, your response` | Neither button is offered. "The poll is closed, so this response is final: it can no longer be changed or withdrawn." |

Rules:

1. Change and withdraw are offered **only while the poll is open and only to the DRep who owns the response**. Ownership is the same test as for the wallet tickets and is re-checked by the server on every request ([#359][t359]).
2. **Only the latest response counts.** A change replaces the earlier response; it is not a second response. A withdrawn response is not counted. Whether it is still listed under "responses by DRep" follows what GovTool's service returns (see "A withdrawn response" below).
3. **Voting power always comes from the server**, on a change as on a first response. The browser never sends it (S3).
4. A change needs the same review step as a first response. A withdrawal needs a confirmation. Both are signed messages, not transactions.
5. After a withdrawal the DRep can respond again; that is a first response and goes through section 12.1.
6. The list card follows: "You responded No" after a change, "You have not responded" after a withdrawal.
7. The live tally updates after either. A reader who has the page open sees the new tally on the next read; no claim is made that it is instant.

**A withdrawn response: the rule.** Decided by Darlington on 21 November 2026, in two answers. Asked whether a withdrawn response leaves no public trace: "If it's on chain we should show it and show the withdrawn status." (decision 28). Asked what to show for Intersect's poll, whose responses are not on chain: "If we're able to show it's withdrawn and historical data, lets show. If it's deleted, then we remove it" (decision 36).

- **1694.io shows what GovTool's service holds, and keeps no record of its own of a withdrawn response.**
- **Branch A, the service still returns the response** with a withdrawn state or with its history: 1694.io lists it under "responses by DRep" marked **"Withdrawn"**, with the history the service returns. It is not counted.
- **Branch B, the service deletes it:** 1694.io removes it. It is no longer listed, and 1694.io keeps no trace of its own: no stored copy, no "Withdrawn" row built from an earlier read, and nothing in a stored tally (section 13).
- **Which branch applies is read from the service's answer, not set in 1694.io.** The build handles both: a response the service returns with a withdrawn state is shown as "Withdrawn"; a response that is absent from the service's answer is absent from the page.
- A response that is on chain, should a group run such a poll, stays visible with the status "Withdrawn" (decision 28).

**What GovTool's published code does: it deletes (branch B).** Read on 21 November 2026 in `IntersectMBO/govtool-proposal-pillar`, branch `main` at commit `9a6bdce4` (17 September 2026), the `bd-poll-vote` API of the backend.

| What was read | What it shows |
| --- | --- |
| The record ([schema.json](https://github.com/IntersectMBO/govtool-proposal-pillar/blob/9a6bdce4308a1af09cc1b6618dc3b171bad35cf7/backend/src/api/bd-poll-vote/content-types/bd-poll-vote/schema.json)) | Five fields: `user_id`, `bd_poll_id`, `vote_result`, `drep_id`, `drep_voting_power`. **No state, no withdrawn or deleted flag, no history** |
| Withdrawing ([routes](https://github.com/IntersectMBO/govtool-proposal-pillar/blob/9a6bdce4308a1af09cc1b6618dc3b171bad35cf7/backend/src/api/bd-poll-vote/routes/bd-poll-vote.js), [controller](https://github.com/IntersectMBO/govtool-proposal-pillar/blob/9a6bdce4308a1af09cc1b6618dc3b171bad35cf7/backend/src/api/bd-poll-vote/controllers/bd-poll-vote.js)) | `DELETE /api/bd-poll-votes/:id`, for the signed-in owner only. The controller writes its own create and update and leaves delete to the framework's default, which **removes the row**. After it the list request no longer returns the response |
| When it is refused ([lifecycles.js](https://github.com/IntersectMBO/govtool-proposal-pillar/blob/9a6bdce4308a1af09cc1b6618dc3b171bad35cf7/backend/src/api/bd-poll-vote/content-types/bd-poll-vote/lifecycles.js)) | Create, update and delete are each refused once the proposal is "submitted for voting" |
| Changing | The update overwrites `vote_result` on the same row. **The earlier response is not kept**: the service holds no history of a change either |
| The poll's counters | A first response adds one to the poll's `poll_yes` or `poll_no`, and a change moves one across. **Nothing lowers them on a delete**, so after a withdrawal the counters can read one too many. 1694.io's tally is computed by its own server from the responses (section 13) and must not be taken from these counters |
| GovTool's own page ([api.js](https://github.com/IntersectMBO/govtool-proposal-pillar/blob/9a6bdce4308a1af09cc1b6618dc3b171bad35cf7/pdf-ui/src/lib/api.js)) | Creates, reads and updates a poll response. **It has no call that deletes one**: the delete route exists in the backend and GovTool's interface does not use it |

- **So, by the published code, a withdrawn response is removed and 1694.io removes it** (branch B), as drawn: "You have no response on this poll", and no row under "responses by DRep".
- **What Intersect's deployed service does is not known (check: builder).** It rides on the same report as the check below: whether the deployed service accepts a delete at all, and whether it then removes the response or returns it with a state. If it returns it, branch A applies and the status "Withdrawn" is shown; that status is specified here and not drawn (section 19.5).
- **The sentence "It replaced your earlier response, Yes"** after a change (the table above) cannot come from the service as published, which keeps no earlier response. It is shown from the answer to the change the reader has just made, in that session, and is not stored by 1694.io **(check: builder, with the same report)**.

**Basis, and what is to confirm.** GovTool's published source lets the owner of a poll response change it or delete it until the proposal is submitted for a vote. **What Intersect's deployed service accepts was not tested** and is to be confirmed with Intersect before the response tickets are built (section 16.3, item 2). If the deployed service refuses one of the two (GovTool's own interface never sends a delete, so that route may be closed or untested there), that control is not offered and the sentence under the response says so; the rest of this section stands.

The dialogs follow spec 03's modal: focus moves in, is trapped, Escape and the close button do what Back, Close or Keep my response does, and focus returns to the control that opened it. A pending step cannot be dismissed into an unknown state: while publishing or withdrawing, Close is not offered. Dialogs do not grow with the viewport.

## 13. The snapshot rule

Decided: "Needs a snapshot" (section 16.1, item 3). It is the rule for the DRep poll; another mechanism states its own rule for when a result is final.

1. **While a cycle is open**, shares are computed from the responses that stand and each responding DRep's voting power read live. The poll card says "Counted so far; the poll is still open" and "Voting power is read live while the cycle is open; once Intersect closes it, the result is counted from a snapshot taken at the close."
2. **At the close**, the voting power of every DRep is frozen from a **snapshot taken at the close**. The result of every poll in the cycle is computed once, from the responses that stand at the close and that snapshot, and stored. It does not change afterwards, whatever happens to delegation. **A response withdrawn before the close is not among the responses that stand:** if the service deleted it, it is in no stored tally and no stored list; if the service returns it with a withdrawn state, it is stored with that state, listed as "Withdrawn" and not counted (section 12.2).
3. **A closed cycle says so:** the group card reads "Intersect budget cycle 2025 is closed and its record is final. … Poll results use the voting-power snapshot taken at the close." The poll card carries "Closed · final result"; "Where this comes from" names the snapshot.
4. **Before a snapshot exists** for a closed cycle (`Proposals: closed cycle, snapshot pending`, `Proposal: closed cycle, snapshot pending`): no shares and no bar are shown. The group card says the snapshot has not been recorded; each card says "Final shares pending" with the number of DReps who responded; the poll card is labelled "Closed · result pending". Live voting power is never shown as the result of a closed cycle.
5. The stale warning never appears on a closed cycle, except on its treasury contract figures (section 6.5, rule 6). For the rest of an open cycle's data it is not set by age (section 6.5).

**Tallies are computed by the server** (decided by Darlington, 20 November 2026). Today the browser fetches at most 1,000 Yes and 1,000 No responses and sums the voting power of the DReps in them, while the head counts it shows are not capped (S5): a poll with more than 1,000 responses on a side is under-counted in power and not in heads, and two readers can see different shares. The API returns one tally per poll: responses and voting power on each side, the total, the threshold of the cycle, whether the tally is live or final, and the snapshot it used.

Data requirement: per cycle, the snapshot's reference (the epoch or the block it was taken at, and when); per poll, the stored tally (responses and power on each side, total, and per DRep: response, power and share). The snapshot must be taken by the service at the close, because the voting power of a past moment cannot be assumed to be reconstructable later from the sources used today. Whether it can be rebuilt for cycles that closed before this ships is open (section 16.3, item 8).

## 14. Who can do what, and comments

### 14.1 Who can do what

| | Visitor (signed out) | Signed-in holder, not a DRep | Signed-in DRep |
| --- | --- | --- | --- |
| Read the list, a proposal, the decision widget, comments | Yes | Yes | Yes |
| Download the CSV | Yes | Yes | Yes |
| Comment and reply, open cycle | No: "Sign in to comment" | Yes, as their GovTool username | Yes, marked DRep |
| Respond to a poll, open cycle, DRep-poll group | No: "Are you a DRep? Sign in with the wallet that holds your DRep key" | No: told why, and that they can still comment | Yes, after the review dialog |
| Change or withdraw their response, open poll | n/a | n/a | Yes, their own only (section 12.2) |
| Anything in a closed cycle | Read only | Read only | Read only; their response is shown and is final |

- A reader who cannot act is told why and what they can do instead. A control that would fail is not offered.
- Who is a DRep, which DRep, and with what voting power are answers from the server (S3). The page does not decide.
- Commenting and responding need a GovTool sign-in in addition to the 1694.io session. The first time, the wallet is asked for it inside the flow (`Poll response: waiting for wallet`); when it has ended, `Poll response: GovTool sign-in ended` asks again without losing the choice.

### 14.2 Comments

- Comments are **inline** on the proposal page, newest first, with **one level of replies**. A reply to a reply is posted as a reply to the same parent.
- Each comment shows the GovTool username, a DRep badge when the author is one, "You" on the reader's own, the date, the text. Five are shown, then "Show n more comments".
- The box says, before the reader publishes: "Published to GovTool as @username, on Mainnet. It appears here and on every site that reads GovTool. **It cannot be edited or removed from 1694.io.**" The username is the signed-in reader's own.
- `publishing a comment` (the box is read-only), `comment not published` (the text is still in the box; Try again), `comment published` (a confirmation, and the comment first in the list), `replying` (the box under the parent, with Cancel).
- **Closed cycle:** comments are shown as they stood at the close; no box, no Reply.
- **Signed out:** "Sign in to comment", with where comments go.

**Markdown in comments** (decided by Darlington, 19 and 20 November 2026). A comment takes the same Markdown as the body of a note (spec 08):

1. Headings, strong and emphasised text, links, images, block quotes, code, and lists, **nested lists included**.
2. **No character limit is shown to the writer.** The 2,500-character counter of the first pass is removed. The technical ceiling is 50,000 characters, the same as a note body and a response; a text over it is refused with a message that names the ceiling, and the text is kept in the box.
3. **Images are shown only when they are 1694.io uploads served through the 1694.io API.** An image from any other host is not loaded; its alternative text is shown as a link label instead. No image is fetched from a third party by the reader's browser. **A comment shows its own uploads only** (decided by Darlington, 21 November 2026, asked "Can one note or response show another's image?" in [!541, note 51948](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/541#note_51948): "No"): an upload is shown as an image only in the comment it was uploaded for, tied once when that comment is published by its uploader on that same proposal and never re-tied; the address of any other upload, a note's or a response's included, is shown as typed (spec 08, section 6.3, rules 5 and 13).
4. **User headings start at h4, by rank** (Darlington, 20 November 2026). The shallowest heading level the author uses in that text becomes h4, the next level used becomes h5, and anything deeper is h6. A comment that uses only `##` and `####` therefore renders them as h4 and h5; a comment that uses `#`, `##` and `###` renders h4, h5 and h6. The page's own outline stops at h3 (section 15.3), so a comment can never add a section to the page. Sizes: `prose-h4` 18/26, `prose-h5` 16/24, `prose-h6` 14/20 (font size / line height, px).
5. No HTML from a comment is trusted. Links open as external links (section 15.1).
6. **"Add an image"** (Darlington, 20 November 2026): the comment box carries the same control, with the same rules, as the response box of a note (spec 08; [#365](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/365)): images only, uploaded to 1694.io and served through the 1694.io API, inserted into the text as Markdown. **The upload quota is the same one** (decided by Darlington, 21 November 2026: "this is fine"): each person, by the session's stake key, may upload at most 20 files an hour and hold at most 100 MB of uploads not yet tied to a note, a response or a comment, counted together with uploads from the note editor and the response box; over either limit the upload is refused (429) with a plain message of its own, "You have reached the upload limit. Try again later." (decided by Darlington, 21 November 2026), and the text is kept in the box (spec 08, section 6.3, rule 12). **Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)):** `Proposal: adding an image` (the button, and "Uploading…" with the publish button disabled), `Proposal: image too large`, `Proposal: image not an accepted type` and `Proposal: image not uploaded` (with Try again). The comment box and the response box of a note are drawn by one helper and are the same control: a text button with the image icon beside Preview, the refusal in red under the box above the hint, and both links under the button where the row cannot hold them (every 375 px board). **The comment box has Preview**, as the response box has, since it is one control (section 16.3b, decision 46). In the comment box the second refusal reads "Only PNG, JPG, GIF and WebP images can be added to a comment." (decided by Darlington, 22 November 2026: "yes, to comment box wording"; section 16.3, item 31). It is drawn so at revision 1740 on the six boards of [`Proposal: image not an accepted type`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=63991c06-1433-5ee7-8328-a4302f4af798&board-id=a014ce0c-dcc7-50a8-8c2d-7f39426c23bc); the response box of a note keeps "…added to a response."
7. **Historical hint, superseded** by item 8. Until revision 1693 the hint under the box read: "Markdown: headings, **bold**, *italic*, lists (nested too), [links](https://…) and images. Images show only when they are 1694.io uploads." It is not a build requirement; use item 8.
8. **Decided hint, one line (Darlington, 20 November 2026: "ok"):** `Markdown works here: headings, bold, italic, lists and links. Use "Add an image" for pictures.` It is the same line as under the response box of a note (spec 08), names the control instead of explaining the upload rule, and replaced the hint of item 7 at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): every board with a comment box carries it, character for character, `Proposal: respond` and `Proposal: responded` on page 12 included, and no board keeps the wording of item 7.
9. **A rendered comment** is drawn since revision 1693 on `Proposal: comment with headings and an image`: an `h4`, an `h5` and an `h6` in `prose-h4`, `prose-h5` and `prose-h6`, an uploaded image and a list nested two deep. The image is a placeholder tile on a layer named `image / uploaded`. None of the writer's headings is larger than the page's own "Comments" heading.

To confirm (section 16.3, item 14): comments are published to GovTool and read by other sites. Whether GovTool accepts 50,000 characters, and how another site renders Markdown and an image that only 1694.io serves, were not tested.

## 15. Handoffs, responsive behaviour, accessibility and localisation

### 15.1 External handoffs

The pattern is spec 07, section 8: the link names its destination and ends with ↗, opens in a new tab with `rel="noopener noreferrer"`, follows the network of the site, and needs no confirmation.

| Link | Destination | Where |
| --- | --- | --- |
| **Take part at Intersect ↗** (primary button) | `https://hydra-voting.intersectmbo.org/`, named by Intersect as the place for submission and voting in its 2026 process. It loaded on 19 November 2026; its 2026 round is closed and no page for a later round was found. **Confirm at build** | List, group card |
| **Member portal on Clarity ↗** (primary button) | Cardano Builder DAO's member portal, as linked from its site | List, group card |
| The related organisation ↗ (label in section 4.1a) | the other organisation's own site, unless it has a page on 1694.io, in which case the link is internal | List, group card |
| Open the DAO's vote on Clarity ↗ | the DAO's governance page on its portal | Proposal, decision widget |
| Open on GovTool ↗ / Open on AdaStat ↗ | the same governance action there, only when the reader chose that view (section 8.3) | Beside View the action; alone on a proposal card's on-chain line |
| Open on GovTool ↗ | the proposal's discussion on `gov.tools`, or `preview.gov.tools` on the preview site | Off-chain proposal |
| Supporting links ↗ | as given by the proposer; `https` only | Off-chain proposal |
| View on Catalyst Explorer ↗ | the proposer's record on Catalyst Explorer | Off-chain proposal |

Every URL comes from the group record or configuration, never from a string in a component. MBOs & Groups now has its own [design and evidence](15-mbos-and-groups.md#13-completion-coverage-and-evidence--26-november-2026); old placeholder boards below are historical inventories, not its current design status. Internal links that remain placeholders: Cardano Entities, Link the organisation's wallet. View the action and On chain now lead to designed boards on pages 12 and 18; see [spec 14, section 9](14-governance-actions.md#9-prototype). Page 19 remains noninteractive.

### 15.2 Responsive, accessibility, localisation

- Widths drawn: 375, 768, 1280 and 1536 px, light and dark. Dialogs do not grow.
- **Summary cards:** four in a row from 1280 px, two by two from 768 px, stacked below.
- **Cycle figures:** two charts side by side from 1024 px, stacked below; closed by default below 768 px.
- **Columns of proposal cards:** one below 768 px, two from 768 px at every wider size.
- **Filters:** a sheet below 1024 px, opened by a Filters button that carries the number applied; menus in a row from 1024 px; a rail 304 px wide at 1536 px with "On chain" first and then the group's own filters. The Group and Cycle menus are in the group card at every width.
- **Proposal page:** one column below 1024 px, with the decision widget first; main column and a 300 px side column from 1024 px; a 416 px side column at 1536 px.
- At 375 px the first proposal card starts well down the page (group card, mandate action, four cards). This is the cost of saying whose process it is and what it produced before listing it, and is recorded as a trade-off.
- Targets are at least 44 px high where they stand alone; checkbox rows are 36 px with the whole row as the target.
- The Group and Cycle menus are listboxes whose options read the name and, for a cycle, its state. Badges carry text; a state is never colour alone.
- **Charts** have a text alternative (the figures beside the marks and "Show as a table") and do not rely on colour (section 7). The stub and the on-chain line of a card use an icon and words.
- Long identifiers break into lines and are never truncated on the proposal page; on a card the short form is used.
- Dates follow the reader's preferences (spec 04, section 15). Amounts are in ada with the ₳ sign and grouped digits; the short form in millions is used only beside a bar, with the full figure in the detail.
- **Localisation.** The page's own wording is translated. A group's name, its cycle labels, its step names, and titles, comments, categories and committees are shown as written. The default list (Intersect, real record), the off-chain proposal (with the Markdown hint in English) and the review dialog are drawn in German, Swahili, Vietnamese, Japanese and Chinese at 1280 and 375 px, with the new group card, mandate card, summary cards and cycle figures. The translations are unreviewed drafts. The boards of the three other groups, the on-chain proposal pages, the decision widgets other than the poll, the open-cycle summary cards, the change and withdraw states and dialogs, the mobile menu and the placeholders are in **English only**.
- Not drawn: 320 px, 200% zoom, right-to-left.

### 15.3 Heading outline

Decided by Darlington, 19 November 2026, and stated for the whole site in spec 03 (amendment in !541, section 2.2.1): exactly one h1 per page, the page title; sections are h2; sub-sections are h3; **the page's own markup stops at h3**. A label inside a card ("Final tally", "Tally so far", "DReps", "Stake pools", "Recipient") is text, not a heading. A dialog's title is an h2 and never adds an h1. User Markdown starts at h4, by rank (section 14.2); the skip from h2 or h3 to h4 is allowed inside user content only.

**Proposals list** (`/cardano-governance-proposals`)

| Level | Heading | Notes |
| --- | --- | --- |
| h1 | Budget proposals | The page title |
| h2 | The group's name, for example "Intersect" | The group card. Group and Cycle are labelled controls, not headings |
| h2 | Mandate action | The action's on-chain title under it is text |
| h2 | Cycle summary | Not visible; names the region of the four cards |
| h3 | Each card's label: "Reached the chain", "Governance outcome", "Awarded and distributed", "Returned to treasury" (or the open-cycle and lump-sum sets) | |
| h2 | Cycle figures | |
| h3 | Each chart's title: "Through the group's steps", "Ada withdrawn by vendors, by month" | |
| h2 | Filters | At 1536 px the rail; in the sheet it is the sheet's title (a dialog title, h2) |
| h2 | Proposals | Not visible; the count line ("39 proposals with an on-chain record") follows it as text |
| h3 | Each proposal's or award's title | |

**Off-chain proposal page** (`/cardano-governance-proposals/{id}`)

| Level | Heading | Notes |
| --- | --- | --- |
| h1 | The proposal's title | |
| h2 | Problem statement; Proposal benefit; Cost breakdown; Supporting links; Who is proposing | Fixed fields of the proposal. Markdown inside a field starts at h4 |
| h2 | Comments (n) | A comment has no heading of its own; Markdown inside it starts at h4 |
| h2 | Respond to the poll, or Your response, or Change your response | Side column; first in the reading order below 1024 px |
| h2 | DRep poll (the decision widget's title for the group) | "Tally so far" and the Yes and No rows are text |
| h2 | Mandate action | "Final tally", "DReps", "Stake pools", "Constitutional committee" are text |
| h2 | Catalyst record | |
| h2 | Where this comes from | |

**On-chain proposal or award page**

| Level | Heading | Notes |
| --- | --- | --- |
| h1 | The action's or the award's title | |
| h2 | Funding steps; On-chain identity; Governance outcome; Awarded and distributed; Returned to treasury | Step names are list items |
| h2 | The decision widget's title: "DRep poll", "How Amaru decided", "DAO member vote", "Operating Group decision" | |
| h2 | Mandate action | |
| h2 | Where this comes from | |

**Dialogs:** the title of each poll-response dialog and of the filter sheet is an h2. **Placeholders** carry an h1 (the page's name) and nothing below it.

At 1536 px the table of contents on the off-chain proposal page is a navigation landmark with a label, not a heading.

**Type styles.** The rename of the shared heading styles to size-based names (`title-2xl` … `title-sm`, `prose-h4` … `prose-h6`) is a separate, later pass over the whole design file; **no style was renamed here**. These boards use the shared styles `heading-1`, `heading-3`, `heading-4`, `body`, `body-strong`, `body-small`, `label`, `caption`, `caption-strong`, `mono`, `mono-large` and `mono-small`, with their Japanese and Chinese counterparts on the translated boards. Where the outline above and a style's old name disagree (a card title drawn in `heading-4` that is an h2 in the markup, a proposal card title in `heading-4` that is an h3), the outline is the requirement: level and size are independent.


## 16. Decisions and what is still open

### 16.1 Decided by Darlington, 19 November 2026, first review

| # | Question | Decision, in his words where it matters | Where |
| --- | --- | --- | --- |
| 1 | The cycle model | Cycles are the organisation's own; it sets when they open and close; the top of the page explains that and links to participation with a primary button. (His first wording said "administrator" and `?administrator=intersect`; superseded by decision 1 of section 16.2.) | Sections 3, 4 |
| 2 | Stale warning only while a cycle is open; a closed cycle says its record is final. What sets the warning on an open cycle was decided on 21 November 2026 (decision 32) | "ok" | Sections 6.4, 6.5, 13 |
| 3 | Results of a closed cycle | "Needs a snapshot" | Section 13 |
| 4 | A poll response is final, with a review step | "ok, let note this in the ticket". **Superseded** the same day by change and withdraw (section 16.2, item 13); the review step stays | Section 12 |
| 5 | The explanations for holders and visitors | ok | Section 14.1 |
| 6 | List layout: 12 a page; two columns from 768, a filter rail at 1536 | ok. Three columns at 1280 and 1536 until 28 December 2026: the cards were too narrow | Sections 6.1, 15.2 |
| 7 | Comments inline, one level of replies, cannot be edited or removed from 1694.io | ok | Section 14.2 |
| 8 | Filters | "note filters are unique to mbos, intersect for example are the only ones currently that has a 'committee' filter" | Sections 3, 4.2 |
| 9 | Cycle labels | "some group funding cycles have version numbers instead of years, like builder dao, lets account for that." Research found Cardano Builder DAO names its cycles "Round 1" and "Round 2"; the labels are the group's own whatever their form | Sections 3, 4 |
| 10 | The DRep poll card | "the drep poll only apply to intersect for now, other groups have their own, sometimes dao, or commitee, this widget will need to be matched to the group" | Section 9 |

### 16.2 Decided by Darlington, 19 and 20 November 2026, for this pass

Decided on 19 November 2026 unless a row says otherwise.

| # | Decision | Where |
| --- | --- | --- |
| 1 | **Naming.** The filter and the concept are "Group"; the URL is `?group=<slug>&cycle=<slug>`, never "administrator". Routes: `/cardano-governance-proposals` (off chain; `/proposals` and `/proposals/{id}` redirect), `/cardano-governance-actions` and `/cardano-governance-actions/{governance action id}` (on chain), `/cardano-mbos-groups`, `/cardano-funded-entities`. Display names: Intersect, PRAGMA, Cardano Builder DAO, AlphaGrowth. **Since decision 35 (21 November 2026) the second is Amaru, slug `amaru`; PRAGMA is the MBO it sits under** | Sections 3, 4 |
| 2 | **Navigation.** "Proposals" in the header becomes a menu with Off chain and On chain; the footer has both as links, plus the footer-only links MBOs & Groups and Cardano Entities ("This will only be a footer link no top"). The mobile menu shows the top navigation items first and the footer-only links below in a quieter treatment. On chain (#361), MBOs & Groups (#362) and Entities (#364) are separate design tickets | Section 5 |
| 3 | A **group defines, as data**: its kind (MBO, DAO or Group), its filters, its funding steps, its cycles with its own labels and order, its decision mechanism, its mandate action and its funding model | Section 4.2 |
| 4 | **Decision widget** matched to the group; poll-only things only where the mechanism is a DRep poll | Section 9 |
| 5 | **Four summary cards** with metrics and charts, in three sets; charts with a text alternative and not by colour alone; "voting body"; the stake pool bar only where stake pools vote; returned to treasury shown as 0 when the chain shows none | Sections 6.2, 7 |
| 6 | **Proposal card:** status from the group's own steps; whether it links to an on-chain action | Section 6.3 |
| 7 | **Mandate action:** a short card on the list, the full card on the proposal page with "View the action"; nothing when there is none. **The link rule:** 1694.io chosen shows our link only; otherwise ours first, then the chosen one; a place with room for one link shows the chosen view's link (corrected 20 November 2026 to match #324 and #361). Things only GovTool can do link to GovTool as a branded, prominent call to action | Section 8 |
| 8 | **On-chain proposal page:** identity, governance outcome, awarded versus distributed, returns; stablecoin milestones as milestones completed; a single Intersect proposal's returns "not attributable" | Section 8.4 |
| 9 | **Not public:** "we can stub and show a cta for them to link their wallet for transparency" | Section 10 |
| 10 | **Prototype:** a Group menu switching between the four groups with their real data ("now we should have 4 ... so maybe a dropdown makes more sense"); Intersect's 2025 closed cycle with real figures; an open cycle only with sample data marked as sample | Sections 4.3, 19 |
| 11 | Intersect's participation button links to `https://hydra-voting.intersectmbo.org/` (confirm at build); the invented second administrator and its "v2" cycle are removed | Sections 4.3, 15.1 |
| 12 | **Logos.** Permission to show the logos of all four groups; official files, unaltered, with a light and dark treatment, a text fallback and the source recorded | Section 4.4 |
| 13 | **Change and withdraw.** While the poll is open a DRep who responded can "Change my response" or "Withdraw my response"; once closed neither is offered and the response is final. "Final" is removed from open-poll wording | Section 12.2 |
| 14 | **Comments take the same Markdown as a note body:** headings, images, no character limit shown (technical ceiling 50,000); images only from 1694.io uploads served through our API; user headings start at h4. **Nested lists are allowed** (20 November 2026: "yes, allow nested list"). 20 November 2026 also: the comment box gets "Add an image", the same control and rules as the response box; heading renumbering is a ranking (shallowest level used becomes h4, the next h5, deeper h6); sizes prose-h4 18/26, prose-h5 16/24, prose-h6 14/20 | Section 14.2 |
| 15 | **Heading outline:** one h1 per page, sections h2, sub-sections h3, markup stops at h3, dialog titles h2, user Markdown from h4. The rename of the type styles is a separate later pass | Section 15.3 |
| 16 | **Poll tallies are computed by the server** (20 November 2026) | Section 13 |
| 17 | Signed-in DRep ownership on comments and poll responses uses the same ownership test as the wallet tickets, re-checked on every request | Sections 12.2, 14.1; [#359][t359] |
| 18 | An organisation that is both a group and an entity has two records | Sections 4, 10 |
| 19 | ADA Handle, the Entities pages, the governance action pages and the group pages are other tickets and are not drawn here | Section 1 |

### 16.2a Decided by Darlington, 20 November 2026, after the pass

| # | Decision | Where |
| --- | --- | --- |
| 20 | **PRAGMA's kind is MBO.** "PRAGMA is technically an MBO. Lets store it as that." Stored as an MBO; the badge reads "Member-based organisation", as Intersect's does. Drawn on the ten boards that show PRAGMA's group card (revision 1338). **The kind stands. Since decision 35 (21 November 2026) PRAGMA is not a group of this page: it is an MBO on MBOs & Groups (#362) and the link from Amaru's card, and those ten boards were redrawn as Amaru at revision 1693 (#367)** | Sections 4.1, 4.1a |
| 21 | **Footer wording** for the two proposal links is "Off-chain proposals" and "On-chain actions", as drawn | Section 5 |
| 22 | **The summary cards do not follow the search and filters**, as drawn | Section 6.2 |
| 23 | **The proposal card is a one-link place** and follows the reader's chosen governance action view, as drawn | Section 8.3 |
| 24 | **Logos from the groups' own sites.** "Lets pull the logos from their website." The labelled slots for Intersect and Cardano Builder DAO are replaced by the official files, unaltered, on every board that shows them (revision 1395) | Section 4.4 |
| 25 | **Cardano Builder DAO's figures: both sources.** "These looks great, lets go with Version A for the builder dao figures." Each summary card shows the chain figure and the group's own reported figure, each labelled with its source, with a line where they differ; the by-source cards per round stand under the charts; the proposal page lists the award and the round totals per source. Written as a general rule for every group. Drawn on the 13 Cardano Builder DAO boards of page 18 and the 2 of page 12; the 16 comparison boards are deleted (revision 1467) | Sections 6.2a and 16.2b |
| 26 | **The logos stay as drawn**, the blue Intersect file on the light theme included: they "look great" | Section 4.4 |

### 16.2b Decided: Cardano Builder DAO's figures, both sources (Version A)

Cardano Builder DAO's own published figures disagree with the chain. Darlington, 20 November 2026, first: "Lets see what both looks like". Two versions were drawn side by side on page 18: Version A with both figures, each with its source, and Version B with the chain's figures only. **Decided by Darlington on 20 November 2026: "These looks great, lets go with Version A for the builder dao figures".** The rule that follows from it is written for every group in section 6.2a.

- **"No figure in the research" in the table below is the boards' text as drawn.** The built wording is "No figure from the group" (section 6.2a, rule 5; decision 29).
- **What was done (revision 1395 to 1467).** The `Proposals: Cardano Builder DAO` and `Proposal: award, Cardano Builder DAO` boards are redrawn to Version A at every size and theme they exist in, and on page 12. The 16 comparison boards, both versions, and their bands are deleted; no board outside them linked to them. Version B is not kept anywhere.
- **Against the comparison boards, three things differ,** each from the general rule: the group's label carries its read date; in a summary card the chain figure is the large one and the group's own is one size smaller; and in a by-source card the figures are all at the right or all under their source.
- **Below 768 px** the cycle figures stay closed behind "Show the cycle figures", as on every list (section 6.1). The state `Proposals: Cardano Builder DAO, cycle figures open` is added at 375 px, light and dark, so that the by-source cards are drawn at that width; the link on the 375 px list leads to it.

The figures, all from the research of 19 November 2026 (dataset fields in brackets). Nothing else from the group is used; where the research holds no figure from the group, the board says so.

| Metric | On chain | The group's own report |
| --- | --- | --- |
| Lump sum received | ₳ 12,000,000, treasury withdrawal `8ad3d454…#26`, enacted 17 August 2025 | No figure in the research |
| Awards made in Round 1 | 20 payments in the Round 1 transaction | 20 companies funded, of 27 funding requests (requests are not on chain) |
| Distributed in Round 1 (29 September 2025) | ₳ 5,541,336 | ₳ 5,541,335. The two differ by ₳ 1 (`cycles[0].aggregates._note`) |
| Distributed in Round 2 (18 March 2026) | ₳ 5,682,679 in 14 payments | 14 companies funded; no amount in the research |
| Both rounds | ₳ 11,224,015 in 34 payments | "11.1 M ADA across 34 proposals"; its KPI dashboard header: "29 projects, 18 funded" (`aggregates_all_cycles.source_disagreement`). These do not agree and the group's pages do not explain why |
| Not in either round | ₳ 775,985 of the lump sum | Not shown per source: the research has no figure from the group |
| Returned to treasury | ₳ 0 in the two distribution transactions; other transactions not scanned | No figure in the research |
| One award (Award 1 of 20) | ₳ 1,130,608 | No figure in the research for a single award |
| Voting members, members requesting funds, participation | Not on chain | 38, 27 and 83% (shown in the steps chart and the decision widget, marked as the DAO's own) |

Board ids, English (the only language these boards exist in):

| Board | Page | Size and theme | Id |
| --- | --- | --- | --- |
| Proposals list | `18 Budget proposals` | 1280 light | `5e86f3c8-84d5-5262-ab64-9b3a2aecd65b` |
| Proposals list | `18 Budget proposals` | 375 light | `3b6b3086-1487-54d9-8391-fdcae341e6ea` |
| Proposals list | `18 Budget proposals` | 1280 dark | `ee2922aa-1ed3-540a-bcb0-7de7873db2ce` |
| Proposals list | `18 Budget proposals` | 768 light | `62be7638-e4fb-5557-a94c-808c285227ef` |
| Proposals list | `18 Budget proposals` | 375 dark | `1683afe9-b745-5af2-ad94-f637c46d15d9` |
| Proposal page (award) | `18 Budget proposals` | 1280 light | `3635066b-58a8-50d9-adc0-0b39fc6984a8` |
| Proposal page (award) | `18 Budget proposals` | 375 light | `2d9e556c-efbc-5ef8-9adf-ca3233b77f0b` |
| Proposal page (award) | `18 Budget proposals` | 1280 dark | `ca812325-c296-5ab2-8713-0f96e2e480ff` |
| Proposal page (award) | `18 Budget proposals` | 768 light | `b44da97c-1ec3-5684-9383-c0bfb2feb387` |
| Proposal page (award) | `18 Budget proposals` | 375 dark | `6f505955-03d2-54c9-accb-482b0bdb1c72` |
| Proposals list | `18 Budget proposals` | 1536 light | `de01bd19-77e0-5a58-bd04-3f121d32adfd` |
| Proposals list, cycle figures open | `18 Budget proposals` | 375 light | `c9e075db-4707-542f-bb04-b11af31ca9f6` |
| Proposals list, cycle figures open | `18 Budget proposals` | 375 dark | `7f61e523-df7b-5357-af0b-dca131c10488` |
| Proposals list | `12 Prototype` | 1280 light | `31bea85e-14b9-5da8-8918-9bfbd91343e0` |
| Proposal page (award) | `12 Prototype` | 1280 light | `1619cced-cd95-5200-87d1-c121fda6394e` |

Deleted at revision 1431: the boards named `Compare A, both sources: …` and `Compare B, chain only: …` (ids `8806054c…`, `b923dedf…`, `46faf22c…`, `4d90e1c2…`, `09d7a31c…`, `e050e832…`, `de9d1df3…`, `aa14d39b…`, `e4064a12…`, `624d3ff9…`, `d3080aa2…`, `6504abb0…`, `0ded4bfd…`, `1e551fa9…`, `49c58f44…`, `71e8b9ef…`). Their pictures at revision 1338 remain in the evidence of that revision.

### 16.2c Decided by Darlington, 21 November 2026: groups, cycles and data

Eight questions put to him on 21 November 2026, each with his answer in his words. Where an answer left something to establish, the row says so. Every point a row left to Darlington was decided later the same day (section 16.2d), and the row points to its decision; what is left is for the build.

| # | Question | His answer | What it means | Where |
| --- | --- | --- | --- | --- |
| 27 | PRAGMA or the Amaru maintainer committee as the group? | "Lets go with the one the put the thing on chain. Then link the Amaru group" | **DECIDED:** the group is the organisation that submitted the governance action on chain; the other organisation is a link from the group card and page. Which one submitted was left to establish, from the chain and with him, because what the chain carries points to the Amaru maintainer committee while "PRAGMA" is drawn and stored as an MBO (decision 20); so was the link's label. **Both decided later the same day by decision 35 (section 16.2d): the group is Amaru; PRAGMA is the link, labelled "A project of: PRAGMA".** | Section 4.1a |
| 28 | Does a withdrawn poll response leave no public trace? | "If it's on chain we should show it and show the withdrawn status." | **DECIDED:** a response that exists on chain stays visible with the status "Withdrawn". Intersect's poll responses are held off chain by GovTool's service, so the condition is not met there and what to show was left open for him: no trace, or "Withdrawn" from 1694.io's own record. **Decided later the same day by decision 36 (section 16.2d).** | Section 12.2 |
| 29 | Where a group reports no figure for a metric, keep "No figure from the group"? | "Yes, keep it" | **DECIDED.** The boards' "No figure in the research" was board-only and was corrected at revision 1693 (#367) | Section 6.2a, rule 5 |
| 30 | Group and cycle slugs as drawn, for example `cardano-builder-dao`? | "This is fine" | **DECIDED:** the slugs as drawn, which were `intersect`, `pragma`, `cardano-builder-dao`, `alphagrowth`; `2025-cardano-budget`, `round-1`, `cardano-prime`. Four cycle slugs that were not written before were left for him. **Decided later the same day: decision 38 (section 16.2d). The group slug `pragma` became `amaru` with decision 35: the group is Amaru.** | Section 3 |
| 31 | Can a cycle without dates be open or closed? | "it should not be possible to add a cycle without dates" | **DECIDED:** a start date and an end date are required on a cycle record; the data layer and every path that adds a cycle refuse one without them. For six real cycles a date is missing or not settled; which date to use was left for him. **Decided later the same day by decision 37 (section 16.2d).** | Section 4.5 |
| 32 | The age threshold, kept from today's code, for calling an open cycle's data stale? | "stale threshold should be a manual flip for off chain data. Only make sense when we can compare staleness with onchain information" | **DECIDED:** no age threshold. For off-chain data "stale" is a flag set by hand on the cycle record; an automatic stale state applies only where a figure can be compared with on-chain information. The mechanism of the flag, and the list of comparable figures, are **(check: builder)** | Section 6.5 |
| 33 | AlphaGrowth shows one entry, the programme itself? | "This is fine for now, we will revisit how to get data when that information exists." | **DECIDED for now.** Revisited when AlphaGrowth publishes awards or payments | Section 6.3 |
| 34 | Vendor contracts: a third-party API first, an own indexer later if needed? | "Yes, I agree" | **REPLACED, 27 December 2026 (#864).** Figures come from the chain, read by 1694.io. Sundae supplies links, project text and a daily comparison: [On-chain treasury tracking](../864-treasury-tracking.md) | Section 17.1 |

### 16.2d Decided by Darlington, 21 November 2026, later the same day: the group, withdrawn responses, dates, slugs

Four answers to what section 16.2c left to establish, each in his words. Decisions 39 and 40 close the two checks that decision 35 opened, on Amaru's badge label and logo.

| # | Question | His answer | What it means | Where |
| --- | --- | --- | --- | --- |
| 35 | Which organisation is the group for the Amaru actions, since the chain names none? | Four messages, in order: "PRAGMA commitee, I don't know if Amaru have their own committee you can research that"; "PRAGMA is the MBO" (typed "PGRAMA"); "Amaru is the group."; "Correct, PRAGMA=MBO like intersect. Amaru group" | **DECIDED: the group is Amaru**, display name "Amaru", slug `amaru`, kind Group. **PRAGMA is a member-based organisation, the same kind as Intersect, and the organisation Amaru sits under**; it is not a group of this page. This row first recorded PRAGMA as the group, from the first two messages alone; the last two correct it. The decision agrees with the anchors, which the scope owners of Amaru's maintainer committee signed and which name no other organisation as an author. **Researched:** Amaru has a committee of its own inside PRAGMA's structure, the Amaru maintainer committee; it submits the actions and administers the funds, and the group card's description says so. The related-organisation link from Amaru's card is "A project of: PRAGMA", to `https://pragma.io/`. Amaru's badge label, "Open-source project", and permission to show its logo were left for him and are **decided by decisions 39 and 40 below**; that the addresses load is **(check: builder)** | Sections 4.1, 4.1a, 4.4 |
| 36 | What to show for a withdrawn response to a poll held off chain? | "If we're able to show it's withdrawn and historical data, lets show. If it's deleted, then we remove it" | **DECIDED:** if GovTool's service still returns the response with a withdrawn state or history, 1694.io shows it marked "Withdrawn"; if the service deletes it, 1694.io removes it and keeps no trace of its own. GovTool's published code deletes the row. What the deployed service does is **(check: builder)** | Sections 12.2 and 13 |
| 37 | Which dates to use for the cycles that lack one? | "Research the dates, if you can't find it we can leave that to the implementation work later" | **DECIDED:** a date is used only where the group's own source states it to the day; otherwise it is set at implementation. **Researched:** four dates found (Intersect 2025: 1 April and 5 May 2025; Amaru's cycles end 31 December 2025 and 31 December 2026); eight are **to be set at implementation (check: builder)** | Section 4.5 |
| 38 | The four cycle slugs not written before: `cardano-budget-2026`, `round-2`, `amaru-treasury-withdrawal-2025`, `amaru-treasury-withdrawal-2026`? | "go with your recommendations" | **DECIDED:** the four slugs stand | Section 3 |
| 39 | Amaru's badge label: "Open-source project"? | "go" | **DECIDED:** the badge of the Amaru group reads "Open-source project". The stored kind stays Group | Section 4.1 |
| 40 | May Amaru's logo be shown? | "go" | **DECIDED:** approved, on the same basis as the logos of the other groups: the official file, whole and unaltered, with the group's name beside it | Section 4.4 |

### 16.3a Decided by Darlington, 21 November 2026, after the list above was written

Two answers, each in his words. Decision 41 closes item 26 of section 16.3, which is removed from that list. Numbers 39 and 40 are used by the decisions on Amaru's badge label and logo. This section was written after the list of section 16.3 and first stood after it; it is placed here so that decisions 27 to 43 read in order. Its number and heading are kept so that links to it still work: "the list above" is the list of section 16.3, which now follows.

| # | Question | His answer | What it means | Where |
| --- | --- | --- | --- | --- |
| 41 | The sentence above Cardano Builder DAO's award cards: "The group publishes no figure for a single award…", in place of "The research has no figure from the group…"? | "Lets do the best we can, I will sync with theme later for the data." ("theme" is "them": the group) | **DECIDED:** the sentence is used as proposed, in full: **"The amount on each card is read from the chain. The group publishes no figure for a single award, so each card shows one figure."** No string a visitor reads says "the research". He will ask the group for its figures later: when 1694.io holds a figure of the group for a single award, the second sentence is removed and the card shows both figures under section 6.2a, rules 1 to 3. No new rule is needed for that | Sections 6.2a and 18 (criterion 27); drawn at revision 1693 (#367); build in #378 |
| 42 | Entity verification: a message signed by the governance action's deposit return address, with an on-chain transaction as the fallback for script addresses, and the statement "controls the address this action's deposit returns to"? | "This is good if you've confirm feasibility and safety from impersonation." | **DECIDED, on conditions.** Feasibility and safety were assessed on 21 November 2026. The method is feasible, and it is safe from impersonation **only if every requirement of section 10.1 is met**. The largest of them: the proof shows control of an address and nothing about who wrote, submitted or was paid by the action, so it gives no permission and attributes no action by itself | Section 10.1; #364 |

### 16.3b Decided by Q under Darlington's delegation, 21 November 2026

He wrote: "Please make all decisions going forward and close all loops on your own". These rows are Q's decisions under that delegation, not his words.

| # | Point | Decided | Where |
| --- | --- | --- | --- |
| 43 | Whether a link between an entity and a wallet has to be proved again, and after how long | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): accepted as section 10.1, requirement 11 states it. A link not proved again within 12 months reads "Last confirmed" with its date until it is | Section 10.1, requirement 11; #364 |
| 44 | The stablecoin figures on the boards (section 8.4; section 17.2): sample figures or real ones | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): they stay sample figures, labelled as sample on the boards, because the research dataset holds no milestone counts for these contracts. Real counts replace them only when a real contract's counts are supplied | Sections 8.4 and 17.2; drawn at revision 1693 (#367) |
| 45 | What is done about the earlier description versions of merged merge requests that carried the detail of the findings of section 2.1 | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): earlier description versions of merged merge requests are left as they are, on the same basis as the git history; removing them needs a signed-in Owner browser session and would not remove the text from the repository history | Sections 2 and 2.1 |
| 46 | Whether the comment box has Preview, which only the response box of a note had | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): yes. The two boxes are one control, so the comment box carries Preview beside Add an image. Drawn at revision 1693 | Section 14.2, item 6; spec 08, section 6.3 |
| 47 | The description on Amaru's group card, which had to name the Amaru maintainer committee | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): as drawn at revision 1693 and quoted in section 4.3. Working copy, like the other cards' paragraphs | Section 4.3 |
| 48 | Two more sentences on the Cardano Builder DAO boards that named the research | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): reworded to "The group publishes no figure for a single award." and "It publishes no amount for Round 2.", by the rule of decision 41 that no string a visitor reads says "the research". Drawn at revision 1693 | Section 6.2a |
| 49 | The GovTool call to action for a mandate action that is still in voting: where it is drawn and what it says | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): on the mandate card of the list and of the proposal page, with the wording of section 8.3 and a secondary button. Section 8.3 had said no such call to action is drawn on these pages; it is amended | Section 8.3 |

### 16.3 To confirm

| # | Open check | Who |
| --- | --- | --- |
| 1 | The URL of Intersect's participation page when its next round opens | Build |
| 2 | **What Intersect's deployed poll service accepts for change and delete.** GovTool's published source lets the owner change or delete a response until the proposal is submitted for a vote; the deployed behaviour was not tested. **And what the deployed service does with a withdrawn response:** removes it, as the published code does, or returns it with a state (section 12.2). GovTool's own interface sends no delete | Build, with Intersect, before the response tickets |
| 6 | **A vector logo file from Intersect and from Cardano Builder DAO before launch: recommended**, not required by the design (section 4.4). The request goes out from a person at Lido Nation. (The blue Intersect file on the light theme, the other half of this item, was decided on 20 November 2026: decision 26) | **Action: Darlington** |
| 7 | Where cycles, their dates, steps and the assignment of a proposal to a cycle are read from (section 17) | Build |
| 8 | Whether a snapshot can be produced for cycles that closed before this ships; until then they show `snapshot pending` | Build |
| 10 | Translations of all strings on these boards | Community reviewers |
| 14 | Comments go to GovTool: whether it accepts 50,000 characters, and how other sites that read GovTool show Markdown and an image only 1694.io serves (section 14.2) | Build, with Intersect |
| 21 | **The eight cycle dates no source states to the day, to be set at implementation:** the start of Amaru's two cycles; the start and the end of Cardano Builder DAO's Round 1 and Round 2 and of AlphaGrowth's Cardano PRIME (section 4.5). No date is derived from a month | Build |
| 22 | Which of Intersect's 2026 dates is the cycle's end date: the close of the poll or the audited results (section 4.5) | Build |
| 23 | **The stale flag:** who sets it and by what mechanism; and which figures can be compared with on-chain information for an automatic stale state (section 6.5) | Build |
| 25 | ~~Which third-party contracts API is read for vendor contracts~~ **Closed, 27 December 2026 (#864):** no third-party API supplies a figure (section 17.1) | Closed |
| 30 | **Cardano Builder DAO's own figure for a single award.** He will ask the group for its figures ("I will sync with theme later for the data"; decision 41). Until 1694.io holds one, each award card shows the chain's figure alone | **Action: Darlington** |
| 27 | That `https://pragma.io/`, the address of the link from Amaru's card, and `https://amaru.global/treasury/`, the source of the card's sentence on the Amaru maintainer committee, load; and that the committee's name and role are still as section 4.1a records them | Build |
| 31 | **The second refusal of Add an image in the comment box.** The boards read "Only PNG, JPG, GIF and WebP images can be added to a response.", the wording [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) gives for both boxes. **Decided by Darlington, 22 November 2026** ("yes, to comment box wording"): the comment box says "…added to a comment."; redrawn at revision 1740 on the six `Proposal: image not an accepted type` boards (section 14.2, item 6). Added 21 November 2026 from the design pass | **DECIDED** |
| 32 | The form of AdaStat's address for a governance action. The boards build it from the transaction hash and the index as two hexadecimal digits (section 8.3) | Build |

Items 12, 13, 15 and 17 of this list were settled or moved on 20 November 2026: 13, 15 and 17 are decided (section 16.2a) and 12, Cardano Builder DAO's figures, was decided later the same day (decision 25, section 16.2b). Items 3, 4, 5, 9, 11 and 16 were decided on 21 November 2026 (section 16.2c, decisions 27 to 33); what each left to establish is carried as items 18 to 24. The other items keep their numbers. Items 18, 19, 20 and 24 were decided later on 21 November 2026 (section 16.2d, decisions 35, 36 and 38), and item 21 became a check for the build (decision 37). Items 28 and 29, Amaru's badge label and the permission to show its logo, were decided on 21 November 2026 (section 16.2d, decisions 39 and 40). Item 30 was added on 21 November 2026 from decision 41. Items 6 and 30 are things only Darlington can do, and are marked "Action: Darlington". Items 31 and 32 were added on 21 November 2026 from the design pass [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367): item 31 is the one item of this list that waits on a decision by him.

### 16.4 Amendments owed to other specs

Not made in this merge request. Specs 03, 04, 07 and 08 are being amended in !541 for the decisions of 19 and 20 November 2026; this document was written to agree with it and does not edit those files. What #245 still needs from them:

| Spec | Amendment |
| --- | --- |
| [03](03-design-system-and-shell.md), sections 4.1 to 4.3 and the sitemap | Header: "Proposals" as a menu (Off chain, On chain) from 1024 px, and as an opening row in the mobile menu. Footer: Off-chain proposals, On-chain actions, MBOs & Groups, Cardano Entities. The mobile menu: navigation first, footer-only links below and quieter. The routes of section 3 in the sitemap. Library: the Header and Footer variants of section 5. **And the whole-file pass** that puts the new header and footer on every page of the design file: done at revision 1693 (section 5; spec 03, section 11.2) |
| [04](04-wallet-and-ownership.md), section 15 (site preferences) | The preference **Governance action view**: 1694.io (default), GovTool, AdaStat, with the link rule of section 8.3 in both its forms. Drawn in the Preferences dialog at revision 1693 (spec 04, section 15.11) |
| [07](07-activity-and-governance.md), sections 7 and 8 | "Voting body" in place of "voting group" in the tally's wording; the governance reference card's links follow the rule of section 8.3; the handoff table gains the rows of section 15.1 |
| [08](08-notes-and-publishing.md) | The Markdown rules of a note body are the reference for comments here (section 14.2): if they change there, they change here |
| Design file, pages 18 and 12 | The boards drawn as PRAGMA are redrawn as Amaru, with Amaru's logo, its badge and the link "A project of: PRAGMA" (#367; sections 4.3 and 4.4): done at revision 1693 |
| Design file, every page | The rename of the shared heading styles to size-based names, and the whole-file pass for the header and footer: both done at revision 1693 (spec 03, section 11.2) |

## 17. Data requirements and gaps

### 17.1 What each part needs and where it can come from

| Need | Where it can come from | Gap |
| --- | --- | --- |
| Governance actions, votes, outcomes, withdrawal addresses, anchors | Chain data; 1694.io already indexes governance actions | None |
| **Group and cycle of an action** | Nothing on chain states it. For Intersect, the withdrawal pays into one of its two treasury contract addresses and the metadata names the budget | **A curated table: group, cycle, action ids, mandate action.** The research dataset is a first version |
| **Action to vendor contract** | Not a field anywhere. Project codes in contract labels, and titles | **A curated mapping**, or one supplied by Intersect. 66 contracts were matched by hand in the research; two enacted 2025 withdrawals have no contract visible |
| **Awarded versus distributed** | Awarded: the enacted withdrawal. Distributed: the milestones paid by the vendor contracts, read from the chain | **Decided, 27 December 2026 (#864), replacing decision 34:** 1694.io reads the contracts itself. [On-chain treasury tracking](../864-treasury-tracking.md) defines each movement, the page states and the freshness rules. Money sent out directly is a separate figure and is never called distributed |
| Returned to treasury | The treasury donation field of transactions that spend from the group's addresses | Per group and per cycle, not per proposal, for Intersect (section 8.4) |
| **Off-chain proposals** that never reached the chain, the amount first asked for, the vendor, the poll result per proposal | The group's own tool (for Intersect: GovTool and its polling tool in 2025, its voting app in 2026; for Cardano Builder DAO: its portal) | **Not read.** Needs each tool's API or an export. Without it the list holds only what reached the chain, and "on chain versus not" is two totals |
| Group record: steps, cycle labels, dates, mechanism, participation link, logo | The group's own documents | Curated, with the source and read date kept. **Seven cycles lack a published start or end date, or which to use is not settled** (section 4.5) |
| Cardano Builder DAO recipient names and applications | Its portal and dashboard | Addresses and amounts only |
| AlphaGrowth awards and payments | Its promised disbursement records and reports | Nothing published |
| Amaru payments | The Amaru treasury journal, or the scope addresses indexed | Not totalled |
| Open-cycle data | The group's live tool | No cycle was open; needs a live source when one opens. A closed cycle is stored as a snapshot (section 13) |
| The limit a cycle's requests are measured against | Free text in Info actions | Curated |

### 17.2 What the boards could not show for lack of data

- Intersect 2025: the 155 proposals that did not reach the chain, and the Yes and No shares of the poll per proposal (drawn with sample shares at revision 1693: section 9).
- A proposal with both halves real: on-chain record and off-chain text.
- A real open cycle. A stablecoin contract with its milestone counts: drawn at revision 1693 with sample figures (section 8.4). The stablecoin figures on the boards stay sample figures, labelled as sample (section 16.3b, decision 44).
- What chain data alone cannot give: who the vendor is as a structured field, what was first asked for, why a milestone was paused or cancelled, delivery against milestones, fiat value, fees kept by an administrator, and payments made after funds leave a contract.

### 17.3 What the build needs from the API

Tickets that exist are named; the rest is to be filed after review.

1. A signed-in 1694.io session on the comment and poll-response routes, the DRep and its voting power taken from the server, checked bodies, and an eligibility answer the page can show: [#359][t359].
2. The GovTool sign-in held by the server: [#360][t360]; on the live site, #357 and #358.
3. Groups and their records (section 4.2), a cycle refused without its start and end dates (section 4.5); `group` and `cycle` on the list request; the group and cycle of each proposal; the filters each group offers.
4. Per cycle: the summary figures of section 6.2 and the series of section 7, each with its source and whether it is measured, reported by the group, or not published.
5. Per proposal: status on the group's steps, the linked governance action if any, and the payment figures of section 8.4.
6. The mandate action of a cycle, and the tally per voting body for any action.
7. **One tally per poll computed by the server**, live or final, and the snapshot at the close (section 13). The browser no longer sums responses.
8. The stale state per cycle, reported only for an open cycle: the flag set by hand for off-chain data and the on-chain comparison where one is possible, with no age threshold (section 6.5). Treasury contract figures carry their own stale state, on open and closed cycles, set after one hour without a check (section 6.5, rule 6). A download that returns the whole filtered cycle.
9. The URL as the only source of list state; the local-storage keys removed. Every string through the translation files.
10. Change and withdraw of a poll response, owner only, refused once the poll is closed, with the voting power taken by the server (section 12.2). A withdrawn response is returned as the GovTool service returns it: with its withdrawn state where the service keeps it, and not at all where the service deleted it; 1694.io stores no copy of its own.
11. Comment bodies as Markdown with the rules of section 14.2: the 50,000-character ceiling, images only from 1694.io uploads (and the upload route behind "Add an image"), headings ranked to start at h4, no HTML.

## 18. Acceptance criteria for implementation

1. `/cardano-governance-proposals` with no parameters shows Intersect's newest cycle with records to every reader, and the address gains `group=intersect&cycle={slug}` without a new history entry. `/proposals` redirects there.
2. The Group menu lists every group; choosing one changes the group card, the cycles, the filters, the step names, the summary card set, the decision widget and the row type, with nothing about any one group written into a component.
3. A cycle label that is not a year works everywhere a year does: menu, card, breadcrumb, badge, address.
4. The header's Proposals item opens a menu with Off chain and On chain; the footer has both, and MBOs & Groups and Cardano Entities appear in the footer and nowhere in the header. Below 1024 px the menu lists the navigation items first and those two below them in the quieter style.
5. The four summary cards are the set for the group's funding model and the cycle's state, and each figure names what it counts.
6. **Returned to treasury is a number**, 0 included, with what was scanned, except for Intersect Cardano Budget 2026 as described in section 6.2. That card explains the missing attribution and shows no amount. **No figure that is not published is shown as 0 or as a dash**: it is the stub, with the wallet link.
7. Every chart has its figures as text and a table of the same data, and can be read in greyscale.
8. The stake pool bar appears on Info actions and not on treasury withdrawals, and the tally says that stake which did not vote counts as No.
9. A proposal card shows a status that is one of the group's own steps, and says in words whether it is linked to an on-chain action.
10. The mandate card appears on the list and the proposal page when the cycle has a mandate action and is absent, with no empty card, when it has none.
11. With the governance action view set to 1694.io there is one link to an action; set to GovTool or AdaStat there are two, ours first; where only one fits, it is the chosen view's.
12. The on-chain proposal page shows both forms of the action id, the anchor and its hash, every withdrawal address, and the tally per voting body with thresholds. No identifier is truncated.
13. A single Intersect proposal's returns read "Not attributable to one proposal" with the cycle's figure when available; a 0 is shown only where the chain shows none for that record.
14. The response card, the review dialog and "responses by DRep" cannot be reached under a group whose mechanism is not a DRep poll.
15. On a closed cycle with a snapshot, every poll share shown is the stored final tally; without a snapshot, no share or bar is shown anywhere. The stale warning cannot be produced on a closed cycle, and on an open cycle it is never produced by the age of the data alone: only by the flag set by hand or by a comparison with the chain (section 6.5). Treasury contract figures are the exception to both: they are stale after one hour without a check (section 6.5, rule 6).
16. A reader who is not a DRep cannot reach the review dialog, and is told why by text that comes from the server's answer. Nothing is published before **Publish response**. While the poll is open the owner can change the response (it replaces the earlier one; one response per DRep is ever counted) or withdraw it and respond again; once the poll is closed both are refused by the API and neither control is shown. No open-poll state uses the word "final".
17. A comment cannot be published without a session; the box states the username, the network and that it cannot be edited or removed from 1694.io, before the button. Replies are one level deep. No character counter is shown; a text over 50,000 characters is refused with the text kept. The shallowest heading level used in a comment renders as h4, the next as h5, deeper as h6; an image from another host is not loaded; "Add an image" accepts images only and stores them as 1694.io uploads.
18. Twelve cards a page; one column at 375 px and two at 768 and 1280 px; two columns beside a 304 px rail at 1536 px.
19. Keyboard: every control is reachable in reading order; menus and dialogs trap and return focus; each filter group is exposed as a group with a name.
20. Both themes meet the contrast floor of spec 03 for text, controls and chart marks.
21. Each page has exactly one h1; no page markup is deeper than h3; a dialog title is an h2 (section 15.3).
22. Poll shares come from the API's tally; the browser makes no call that sums DRep voting power.
23. A cycle cannot be stored without a start date and an end date: the data layer and the seed both refuse it, and say which is missing (section 4.5).
24. Where a group reports figures but none for a metric, the row reads "No figure from the group"; "No figure in the research" appears nowhere on the built site.
25. Where the group record names a related organisation, the group card carries the link to it; where it names none, nothing is shown (section 4.1a). For Amaru it reads "A project of: PRAGMA" and goes to `https://pragma.io/`; the card's description names the Amaru maintainer committee as the body that submits the actions and administers the funds. `?group=amaru` is the group's address; `?group=pragma` is an unknown group.
26. A withdrawn poll response follows GovTool's service: where the service no longer returns it, it appears nowhere on 1694.io, in no list, tally or stored result; where the service returns it with a withdrawn state, it is listed as "Withdrawn" and is not counted (section 12.2).
27. No string a visitor reads contains "the research", in any language: not in a component, a translation file or the group record. The line above Cardano Builder DAO's award cards reads "The amount on each card is read from the chain. The group publishes no figure for a single award, so each card shows one figure.", and its second sentence is absent for a group whose figure for a single award is held (section 6.2a).

## 19. Evidence and open limitations

### 19.1 Penpot source

File `1694.io 2.0`, id `567e025f-9099-812e-8008-f346ae1e37b3`, **revision 1467**, written on 20 November 2026 with the guarded incremental writer and read back. The pass itself ended at revision 1330; the comparison boards and PRAGMA's kind were written afterwards as 1330 to 1338 (section 19.2a), and the logo files as 1340 to 1395 (section 19.2b), and Cardano Builder DAO's figures by source as 1395 to 1467 (section 19.2c). The write changed pages `18 Budget proposals`, `12 Prototype` (the seven budget boards and twelve new ones) and `11 Library` (containers moved for 25 new variants; no component removed or changed). No board of any other page was touched.

**Since the design pass [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367): revision 1693**, written on 21 November 2026 with the guarded writer and read back. That write went through the whole file (section 19.2d). The ids in the tables below were read again from the read-back of revision 1693: every family listed keeps its first board's id and its number of boards, and three families carry a new name.

**The pass made three writes, and the file stands at revision 1736.** Revision **1693** is the first write, of the whole file. Revision **1722** is the second (1695 to 1722): it added page `19 Budget proposals: languages` and replaced the board of `00 Read me` and the type scale sheet of `05 Foundations`. Revision **1736** is the third (1724 to 1736): it corrected one Japanese board of page 19 and moved 91 boards of that page down. The file holds **20 pages and 1,946 boards**. The second and third writes changed no board of page 18 or page 12 and no board id; the ids of page 19 below were read from the read-back of revision 1736.

Page `18 Budget proposals` (id `63991c06-1433-5ee7-8328-a4302f4af798`): **321 boards in 78 families.** The table lists the 77 families of the pass; the family `Proposals: Cardano Builder DAO, cycle figures open` (2 boards, 375 light and dark) was added at revision 1467, and the four comparison families of revision 1338 were deleted then. **At revision 1693 the page holds 401 boards in 91 families:** 13 families were added (the second table below), three were renamed from PRAGMA to Amaru with their ids unchanged, and none was removed. Every Cardano Builder DAO board id is in section 16.2b. The id is that of the family's first board; every board's id is in the read-back.

| Family | Boards | Sizes and themes | Id of the first board |
| --- | --- | --- | --- |
| `Proposals` | 18 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 1280 light de, 375 light de, 1280 light sw, 375 light sw, 1280 light vi, 375 light vi, 1280 light ja, 375 light ja, 1280 light zh, 375 light zh, 1280 dark ja, 1536 light, 1536 dark | `d48f70c8-bb87-581a-bd94-ddb210489e47` |
| `Proposals: open cycle` | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `4bd00ade-d9aa-53e9-b4ae-16103899d6d5` |
| `Proposals: cycle menu open` | 3 | 1280 light, 375 light, 1280 dark | `85c62c73-cca0-5529-b284-24a8d6c2605c` |
| `Proposals: search results` | 3 | 1280 light, 375 light, 1280 dark | `aaf1e303-4575-55be-bcf4-6012627a4e38` |
| `Proposals: filters applied` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 1536 light | `b17c9ef1-bdfb-5c26-a348-6214b5b1041a` |
| `Proposals: filters open` | 3 | 1280 light, 375 light, 1280 dark | `6bfd5484-4972-5dd4-bb2e-496f003e9b12` |
| `Proposals: sort open` | 3 | 1280 light, 375 light, 1280 dark | `91c6eccc-59ea-5869-88e0-6f901dc8a2ec` |
| `Proposals: signed in as a DRep` | 3 | 1280 light, 375 light, 1280 dark | `c5e201db-14a2-5c7f-9fb6-66d8489c12ca` |
| `Proposals: first load` | 3 | 1280 light, 375 light, 1280 dark | `fa64dce0-a489-508b-b8c4-f72477981e87` |
| `Proposals: loading the next page` | 3 | 1280 light, 375 light, 1280 dark | `2bfdec8d-fdd4-5b29-a324-90496dcd989b` |
| `Proposals: no matches` | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `7c8979ba-b4af-5e32-b4db-5f4130298c6a` |
| `Proposals: source unavailable` | 3 | 1280 light, 375 light, 1280 dark | `56490e40-098c-5415-bf53-1c271c5cd6e9` |
| `Proposals: stale data` | 3 | 1280 light, 375 light, 1280 dark | `057e37c2-14c2-569b-ada7-40b023f0851d` |
| `Proposals: cycle with no records yet` | 3 | 1280 light, 375 light, 1280 dark | `4310d97c-62ce-5ab9-9e11-17962c6d63a1` |
| `Proposals: preparing the download` | 3 | 1280 light, 375 light, 1280 dark | `d4dccd11-736a-5668-8636-df218f1013c8` |
| `Proposals: closed cycle, snapshot pending` | 3 | 1280 light, 375 light, 1280 dark | `a2969652-6d8b-55cb-be1b-f61a7bb04482` |
| `Proposals: group menu open` | 3 | 1280 light, 375 light, 1280 dark | `44d39576-ae50-5af4-9d02-a3d3583cc8cc` |
| `Proposals: unknown group in the address` | 3 | 1280 light, 375 light, 1280 dark | `ea210a83-f99a-54e3-a21b-3dc5ca54662a` |
| `Proposals: Amaru` (`Proposals: PRAGMA` until revision 1693) | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 1536 light | `257448da-303f-57a0-bbb2-42393640af29` |
| `Proposals: Cardano Builder DAO` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 1536 light | `5e86f3c8-84d5-5262-ab64-9b3a2aecd65b` |
| `Proposals: AlphaGrowth` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 1536 light | `592031c7-2288-53a8-a584-c71da2476d37` |
| `Proposals: navigation menu open` | 6 | 1280 light, 1280 dark, 375 light, 375 dark, 768 light, 768 dark | `091f8fb5-447e-507d-b57c-aa9756a8ede7` |
| `Proposals: Amaru, cycle menu open` (`Proposals: PRAGMA, cycle menu open` until revision 1693) | 3 | 1280 light, 375 light, 1280 dark | `525b594f-1c90-5d33-9819-4a6ff39f9d55` |
| `Proposals: cycle figures open` | 1 | 375 light | `df904d5f-e799-5bd3-a128-2ea16920f5e9` |
| `Proposals: Cardano Builder DAO, cycle figures open` (added at revision 1431) | 2 | 375 light, 375 dark | `c9e075db-4707-542f-bb04-b11af31ca9f6` |
| `Proposals: another governance action view chosen` | 3 | 1280 light, 375 light, 1280 dark | `49932d8c-9fd5-5c48-b189-3f5ef32aa956` |
| `Proposal` | 18 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 1280 light de, 375 light de, 1280 light sw, 375 light sw, 1280 light vi, 375 light vi, 1280 light ja, 375 light ja, 1280 light zh, 375 light zh, 1280 dark zh, 1536 light, 1536 dark | `31879019-4a55-5b5f-b421-9e76bb972154` |
| `Proposal: open cycle` | 3 | 1280 light, 375 light, 1280 dark | `be1fdd40-b0bc-5c11-8e18-c92a3c0eef20` |
| `Proposal: signed in, not a DRep` | 3 | 1280 light, 375 light, 1280 dark | `5b2adc94-12de-5892-b41d-ffb5225191ce` |
| `Proposal: signed in as a DRep` | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `89baa414-53b6-5393-8486-b47fbc06e8bd` |
| `Proposal: response chosen` | 4 | 1280 light, 375 light, 1280 dark, 1536 light | `5b6a17cc-f8b7-5702-969c-4d1d6e3b576a` |
| `Proposal: response published` | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `8be4a8ab-d1eb-54ec-be9e-fd22aac73ef5` |
| `Proposal: changing your response` | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `880edf5f-316b-5a07-8264-fc12b2e7df1b` |
| `Proposal: response changed` | 3 | 1280 light, 375 light, 1280 dark | `d7a35745-a9d4-5dec-a469-c4ce8bd94712` |
| `Proposal: response withdrawn` | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `5a49e607-b8ba-587e-a5be-689f9564afa4` |
| `Proposal: closed cycle, your response` | 3 | 1280 light, 375 light, 1280 dark | `44b1a9db-743f-5c76-a21c-2f524021a13f` |
| `Proposal: responses by DRep` | 3 | 1280 light, 375 light, 1280 dark | `f6313733-de3f-553c-ba4e-c9f1a99556a4` |
| `Proposal: no poll` | 3 | 1280 light, 375 light, 1280 dark | `46f9e96b-940a-582e-a2e4-b6b9bab70146` |
| `Proposal: poll results unavailable` | 3 | 1280 light, 375 light, 1280 dark | `a73002ae-bdd6-565f-ab48-8bf011071d59` |
| `Proposal: comment drafted` | 3 | 1280 light, 375 light, 1280 dark | `48208c13-671e-53e0-a764-697791acab09` |
| `Proposal: publishing a comment` | 3 | 1280 light, 375 light, 1280 dark | `326d4335-2d19-55da-b488-b30b4ff1e7a4` |
| `Proposal: comment not published` | 3 | 1280 light, 375 light, 1280 dark | `203aa4aa-4919-531a-a037-4a95920ba1ab` |
| `Proposal: comment published` | 3 | 1280 light, 375 light, 1280 dark | `5c8008ab-89f4-5be6-803a-cda9934c17ae` |
| `Proposal: replying` | 3 | 1280 light, 375 light, 1280 dark | `33170eb5-8b67-5aea-b9b1-cac02eb9f15e` |
| `Proposal: no comments yet` | 3 | 1280 light, 375 light, 1280 dark | `02fdda4a-c1c6-5e37-9ce4-6c5eb7edccc4` |
| `Proposal: loading` | 3 | 1280 light, 375 light, 1280 dark | `5c279157-0fb0-518c-8c9c-03d6606067c2` |
| `Proposal: could not load` | 3 | 1280 light, 375 light, 1280 dark | `9f2c618f-b7af-5b58-8a22-24b239be7ca9` |
| `Proposal: stale data` | 3 | 1280 light, 375 light, 1280 dark | `e9725100-dd4a-5ff4-a816-eddaefa6e5e3` |
| `Proposal: long content` | 3 | 1280 light, 375 light, 1280 dark | `a0e88816-9a28-5b7e-8541-93a26eb17b39` |
| `Proposal: closed cycle, snapshot pending` | 3 | 1280 light, 375 light, 1280 dark | `a6458cc1-d131-57c4-a93a-3c95724e50e5` |
| `Poll response: review` | 15 | 1280 light, 375 light, 1280 dark, 1280 light de, 375 light de, 1280 light sw, 375 light sw, 1280 light vi, 375 light vi, 1280 light ja, 375 light ja, 1280 light zh, 375 light zh, 1280 dark de, 1536 light | `59e8869a-a85e-5b2c-a027-fc4837e4bd15` |
| `Poll response: waiting for wallet` | 3 | 1280 light, 375 light, 1280 dark | `f979a093-8811-56cd-becd-a58b734f6901` |
| `Poll response: publishing` | 3 | 1280 light, 375 light, 1280 dark | `db3a3186-0bc0-56b9-b469-1532dce0124c` |
| `Poll response: published` | 3 | 1280 light, 375 light, 1280 dark | `8255ab36-b8e6-5c3e-9212-23cbd5ccc49a` |
| `Poll response: not published` | 3 | 1280 light, 375 light, 1280 dark | `040890ac-7554-5cf6-8047-4ed34fa2d50d` |
| `Poll response: signature declined` | 3 | 1280 light, 375 light, 1280 dark | `9d0e0095-ec60-5b09-b905-9a37173408f1` |
| `Poll response: GovTool sign-in ended` | 3 | 1280 light, 375 light, 1280 dark | `30845a60-4d61-5d3d-acc5-8c67d686e699` |
| `Poll response: poll has closed` | 3 | 1280 light, 375 light, 1280 dark | `f44e5765-0db0-50cb-842e-9753230a73f6` |
| `Poll response: review a change` | 3 | 1280 light, 375 light, 1280 dark | `483eb31b-ef8b-5309-ab25-ce2510c784ed` |
| `Poll response: change published` | 3 | 1280 light, 375 light, 1280 dark | `f74c1d9f-98cf-5f14-aaf4-9b442955cbfb` |
| `Poll response: change not published` | 3 | 1280 light, 375 light, 1280 dark | `223f8c40-0632-5891-8ef0-0dc650922118` |
| `Poll response: change, signature declined` | 3 | 1280 light, 375 light, 1280 dark | `c158dfa9-cc32-5e59-9122-54e0f574b141` |
| `Poll response: poll closed before the change` | 3 | 1280 light, 375 light, 1280 dark | `c6aad931-0c79-542c-b330-0dd132a5c9e6` |
| `Poll response: withdraw` | 3 | 1280 light, 375 light, 1280 dark | `c681c2b2-fdc6-5bcb-b6b6-a4536ae5b6fc` |
| `Poll response: withdrawing` | 3 | 1280 light, 375 light, 1280 dark | `e001a233-7368-5902-8124-f2933b9eb31b` |
| `Poll response: withdrawn` | 3 | 1280 light, 375 light, 1280 dark | `bd2b03b4-b590-57af-9e30-4d37b9c29f74` |
| `Poll response: not withdrawn` | 3 | 1280 light, 375 light, 1280 dark | `69ebd28e-96ff-5a05-9a95-7b298afc0f20` |
| `Poll response: poll closed before the withdrawal` | 3 | 1280 light, 375 light, 1280 dark | `9474011f-1abf-51a5-a873-6ab7e22586f8` |
| `Proposal: on chain, Intersect` | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `993532da-c4e9-5ac4-88a5-f706d27ec9be` |
| `Proposal: on chain, Amaru` (`Proposal: on chain, PRAGMA` until revision 1693) | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `3fa50579-53b6-5f36-aa68-7c82ae3eb528` |
| `Proposal: award, Cardano Builder DAO` | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `3635066b-58a8-50d9-adc0-0b39fc6984a8` |
| `Proposal: programme, AlphaGrowth` | 5 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark | `b7f02faf-f3a5-5b72-8825-b014b099276f` |
| `Proposal: on chain, another governance action view chosen` | 2 | 1280 light, 375 light | `d43bfe2a-3556-523a-81aa-f82234fe19ae` |
| `Governance actions: on chain (to design)` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `29117e37-d826-519e-9a79-c08a6fffba47` |
| `Governance action (to design)` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `d046a1b8-a478-5ca2-bf71-6b7c1b3c8c34` |
| `MBOs and groups (to design)` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `b12efadb-7f87-5ee6-9f78-8a76867877f3` |
| `Entities (to design)` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `0f7068e7-e636-5dca-b177-6f10f465b884` |
| `Navigation: today and with the Proposals menu` | 4 | 1280 light, 1280 dark, 1536 light, 1536 dark | `289189f4-95ad-594d-b5b4-542396d44d6c` |

The 13 families added at revision 1693 (80 boards), last on the page. All are English only, and page 19 holds no translation of them; the eight budget families have no 1536 px board:

| Family | Boards | Sizes and themes | Id of the first board |
| --- | --- | --- | --- |
| `Proposals: AdaStat chosen as the governance action view` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `547cbd2d-884d-5d4a-9625-5b45d191873a` |
| `Proposal: on chain, AdaStat chosen as the governance action view` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `266aaceb-884f-524e-aa45-7422b0fd322b` |
| `Proposals: mandate action in voting` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `ae583edb-1f4e-5a98-9212-3dbd6f8fc2fa` |
| `Proposal: mandate action in voting` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `5a32b349-2dd9-5c44-9c7b-cee4bb59a64f` |
| `Proposal: on chain, stablecoin contract (sample figures)` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `a6db3ce1-d4b6-5a31-b6a2-3081eb300043` |
| `Proposals: unknown cycle in the address` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `79b6c9a3-b839-52d5-a9e5-f33f95e2edbd` |
| `Proposals: filter dropped from the address` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `944b7885-2822-523a-a326-041c4cfe078c` |
| `Proposal: on chain, Intersect, poll shares imported (sample figures)` | 6 | 1280 light, 375 light, 1280 dark, 768 light, 375 dark, 768 dark | `baaebbba-0e16-5093-b6fb-1facf8c06614` |
| `Proposal: adding an image` | 7 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark, 1536 light | `65f0de42-becf-5036-83d9-f7653d568cf7` |
| `Proposal: image too large` | 6 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark | `258060e8-16c3-536c-b40c-877d1526da47` |
| `Proposal: image not an accepted type` | 6 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark | `a014ce0c-dcc7-50a8-8c2d-7f39426c23bc` |
| `Proposal: image not uploaded` | 6 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark | `84d6f1bf-2f04-5207-b630-d634db11ed45` |
| `Proposal: comment with headings and an image` | 7 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark, 1536 light | `f796b61f-9f1b-564e-a0b5-64dffdd80ae9` |

Page `19 Budget proposals: languages` (id `1e885820-513f-590d-bf9e-d11a57af1c0f`), added at revision 1722: **250 boards in 25 families.** Each family has ten boards: the light theme at 1280 and 375 px in German (`de`), Swahili (`sw`), Vietnamese (`vi`), Japanese (`ja`) and Simplified Chinese (`zh`), named `<family> — <width> — light — <language>`. The English boards of the same families are on page 18. The id is that of the family's first board, `<family> — 1280 — light — de`; every board's id is in the read-back of revision 1736.

| Family | Boards | Id of the first board |
| --- | --- | --- |
| `Proposal: changing your response` | 10 | `b9c35a42-7dbb-50c9-a417-2c5ac47bbf6f` |
| `Proposal: response changed` | 10 | `ec8a08bc-1162-51a8-ac2e-2ac829e0a085` |
| `Proposal: response withdrawn` | 10 | `1c4b594e-6cd3-55d4-a224-0dac960b2710` |
| `Poll response: review a change` | 10 | `1eaea0a3-5c0e-5303-848c-798dc6458244` |
| `Poll response: change published` | 10 | `bc79d66e-d533-59a4-a8c1-ad98bd7a6568` |
| `Poll response: change not published` | 10 | `89d195ee-3f73-59fd-b9e0-cbc8896a4d0d` |
| `Poll response: change, signature declined` | 10 | `03bbba97-1602-5ff5-b630-ba8bb0f58911` |
| `Poll response: poll closed before the change` | 10 | `9eb1e917-e696-52c1-894f-7c25e6e27385` |
| `Poll response: withdraw` | 10 | `8a63bb1b-474a-56a3-b2ac-6c9bb97e635b` |
| `Poll response: withdrawing` | 10 | `e998c512-dcf5-56b9-895e-d759fe80463e` |
| `Poll response: withdrawn` | 10 | `fbfeb1cc-f675-57ec-83a4-47c491f33f9d` |
| `Poll response: not withdrawn` | 10 | `f1769871-2e9a-5b17-b4ff-95eaa92a700c` |
| `Poll response: poll closed before the withdrawal` | 10 | `a224a821-d054-5f64-a4a5-dd5dc256a87e` |
| `Proposals: navigation menu open` | 10 | `a5013b01-dfe5-56e7-bedd-ee880cf892a8` |
| `Proposals: Amaru` | 10 | `e99d8369-cfda-5eb5-b754-d62ea72027e5` |
| `Proposals: Cardano Builder DAO` | 10 | `9b4a5272-7c92-55d8-9061-12cd2de88830` |
| `Proposals: AlphaGrowth` | 10 | `75aa6ecd-6e25-5b09-a209-66293715a556` |
| `Proposal: on chain, Intersect` | 10 | `05897ef4-7723-54e3-9024-d78ee944c886` |
| `Proposal: on chain, Amaru` | 10 | `42676290-10d8-5352-878b-0874f024721e` |
| `Proposal: award, Cardano Builder DAO` | 10 | `e510e970-e88e-5c4a-a76d-440487675c65` |
| `Proposal: programme, AlphaGrowth` | 10 | `f251916d-5b56-54a1-a11d-721e45564114` |
| `Governance actions: on chain (to design)` | 10 | `d1e07675-cf2c-5b91-80df-fba9df25b5e9` |
| `Governance action (to design)` | 10 | `f5cdc9a3-2795-5db0-90b7-537dc3783e5d` |
| `MBOs and groups (to design)` | 10 | `eb2bf8b7-5cb5-5f4f-b436-b3a7467fd046` |
| `Entities (to design)` | 10 | `cbc7e818-6b19-51c0-9e31-65cbcb3ecab2` |

- **Why a page of its own.** 250 more boards on page 18 would have made 651 on a page whose viewer already crashes the headless browser about one time in three. Decided 21 November 2026 by Q under Darlington's delegation.
- **No links.** The boards of page 19 carry no interaction: Penpot's viewer follows a link only within a page, and the English boards are on page 18.
- **Strings.** 258 strings were added for these boards, each held in the six languages. Every translation is an unreviewed draft for community reviewers.
- **Left in English on these boards,** as on the translated boards of page 18: the status badges of a group's steps ("Treasury withdrawal enacted", "Milestone payments in progress"), the groups' own step names, cycle labels, scope names and AlphaGrowth's split labels, "Open cycle (sample)", the design note under each board, and the rows of the Intersect chart on the 1280 px menu board.
- **Not drawn in these languages:** the dark theme, 768 px and 1536 px.

Page `12 Prototype`: 114 boards, of which these 19 belong to this ticket (1280 px, light).

| Board | Id |
| --- | --- |
| `Proposals` | `d01be85a-a509-5879-a7fa-c18231f9edf6` |
| `Proposal` | `16c8ff79-e2f9-5ca7-9312-f440b93cea35` |
| `Proposals: open cycle` | `79778185-fa01-5cae-98c5-9c48543609f5` |
| `Proposal: respond` | `65e34c6b-8ab2-58c0-9b4a-e9381004093e` |
| `Proposal: responded` | `523edbba-8a20-50c4-a6ad-78bb7d4aaafd` |
| `Poll response: review` | `a03bdb87-75d8-550a-83bb-96c583959053` |
| `Poll response: published` | `614041cd-feea-5bf3-8a2c-b08912ca6826` |
| `Proposals: Amaru` (`Proposals: PRAGMA` until revision 1693) | `9c064cc1-0e5c-5d8a-a71d-16da61edf562` |
| `Proposal: on chain, Amaru` (`Proposal: on chain, PRAGMA` until revision 1693) | `e156fdbc-57cd-59e0-bd52-4c633cdc548d` |
| `Proposals: Cardano Builder DAO` | `31bea85e-14b9-5da8-8918-9bfbd91343e0` |
| `Proposal: award, Cardano Builder DAO` | `1619cced-cd95-5200-87d1-c121fda6394e` |
| `Proposals: AlphaGrowth` | `7bc90e73-cc1e-5f7e-94b9-0a4ac276d1da` |
| `Proposal: programme, AlphaGrowth` | `e783876a-7eb1-596f-8c82-b2fc9509b657` |
| `Proposals: group menu open` | `3c6c39ab-9a8e-5f4d-a82e-b8f3c16f3829` |
| `Proposals: navigation menu open` | `eea0a50b-0362-5f71-8e38-90c87455af0d` |
| `Governance actions: on chain (to design)` | `23894fb7-ea97-55c4-af8f-f82a025c86ce` |
| `Governance action (to design)` | `5e1984bb-6e74-570e-ae14-898b4b59b3b8` |
| `MBOs and groups (to design)` | `a5ec5b78-946a-53f0-940a-f86a25c3c77e` |
| `Entities (to design)` | `c05d0f2a-d0e6-57d4-88f6-d8db82aea5b5` |

Flows on page 18 (nine): Browse a closed cycle and read a proposal; Switch to the open cycle; Respond to a poll as a DRep; Comment on a proposal; Recover when the source is unavailable; Switch between the four groups; Read an on-chain proposal and its mandate action; Open the Proposals menu; Change or withdraw a poll response.

Links: page 18 holds 2,620 board links and 482 external links, page 12 holds 1,169 and 167. Every board link leads to a board on its own page. At revision 1338 the writer counted 5,899 links with a board as destination in the whole file (5,601 at revision 1330); the 298 added were on the comparison boards. At revision 1467 it counts 5,631: the comparison boards and their links are gone, and the two new boards carry theirs. Counted on the read-back at 1467: page 18 holds 2,650 links that navigate and 484 external links; page 12 holds 1,112 and 167. At revision 1693 the writer counts 6,434 links in the whole file.

### 19.2 What changed in this pass (revision 1240 to 1330)

- **Page 18:** 209 boards became 319. 130 added, 189 replaced, 20 deleted. Deleted: the boards of the invented second administrator and its "v2" cycle, and the administrator filter states. Every remaining board was replaced, because the header (Proposals menu), the footer (new links), the group card and the wording changed on all of them.
- **Added families:** the three other groups' lists; the group menu; the navigation menu at 1280 px and the mobile menu at 375 and 768 px, light and dark; the on-chain proposal page for each of the four groups; another governance action view chosen (list and proposal); cycle figures open; PRAGMA's cycle menu; unknown group in the address; `Proposal: changing your response`, `response changed`, `response withdrawn`; ten dialogs for changing and withdrawing a response; four placeholders at six sizes; `Navigation: today and with the Proposals menu`.
- **Changed on the kept families:** "Group" in place of "administrator" everywhere; the group card with the Group and Cycle menus; the mandate action card; the four summary cards and the cycle figures in place of the first pass's four figures; status from the group's steps and the on-chain line on every card; Intersect's participation link; "final" removed from every open-poll state; Change my response and Withdraw my response on `Proposal: response published`; the comment box hint (Markdown, no counter).
- **Page 12:** the seven budget boards replaced; twelve added at the end (three group lists, three proposals, the group menu, the navigation menu, four placeholders). No other board of the prototype moved.
- **Page 11 Library:** 25 variants added to the existing Header and Footer component sets (212 components in 42 sets); 18 containers replaced to hold them. No component was removed or changed.
- **Removed from the design:** the sample second administrator, the "v2" sample cycle, and the sample-group cards that showed Intersect's poll bar.

### 19.2a What changed after the pass (revision 1330 to 1338)

- **Page 18:** 319 boards became 335. 16 added last on the page, in two rows: the comparison families `Compare: Cardano Builder DAO figures, list` and `… proposal page`, each with Version A and Version B at 1280 and 375 px, light and dark. No existing board moved. (These 16 boards were deleted at revision 1431, once the choice was made: section 19.2c.)
- **PRAGMA's kind:** nine boards of page 18 replaced (`Proposals: PRAGMA` at six sizes and themes, `Proposals: PRAGMA, cycle menu open` at three) and one of page 12 (`Proposals: PRAGMA`): the badge reads "Member-based organisation" and the first sentence of the card says "member-based organisation (MBO)".
- No component, colour or text style was added, removed or changed. No other page was touched.

### 19.2b The logo files (revision 1340 to 1395)

- **Between 1338 and 1340** the file was opened in Penpot's editor, which stored text positions on pages 08 and 18 (revisions 1339 and 1340). No board, text or colour changed: every board still equalled the verified base.
- **Four image files** were added to the file's media: Intersect's `Logo-1.png` and `Logo.png`, Cardano Builder DAO's `cbdaoLogo.webp` and `cbdaoIcon.webp` (section 4.4).
- **Page 18:** 95 boards now carry a logo file where the labelled slot stood: 81 with Intersect's (every `Proposals…` list of Intersect, at every size, theme and language drawn) and 14 with Cardano Builder DAO's (`Proposals: Cardano Builder DAO` at six sizes and themes and the eight comparison lists). The tile is wider than the slot was, so the name and the badge beside it moved right; on four lists at 375 px (German, Swahili, Vietnamese, Japanese) the badge moved to its own line and the board grew by 32 px. The 226 boards in the rows below moved down 32 px with no change in content. 321 boards were rewritten in all; the page still holds 335.
- **Page 12:** the five boards that show a group card: `Proposals`, `Proposals: open cycle`, `Proposals: group menu open`, `Proposals: navigation menu open` (Intersect) and `Proposals: Cardano Builder DAO`.
- No component, colour or text style was added, removed or changed. No other page was touched. The logo is an image fill on a rectangle; it is not a library component.
- **How it was written:** one board of page 12 first (1340 to 1342), rendered to see that Penpot draws the file; then the rest (1342 to 1395).

### 19.2c Cardano Builder DAO's figures by source (revision 1395 to 1467)

Two writes with the guarded incremental writer, both read back and verified board by board.

- **1395 to 1431, the decision drawn. Page 18:** 335 boards became 321. **11 changed in content:** `Proposals: Cardano Builder DAO` at 1280 light and dark, 375 light and dark, 768 light and 1536 light; `Proposal: award, Cardano Builder DAO` at 1280 light and dark, 375 light and dark and 768 light. **2 added,** last on the page: `Proposals: Cardano Builder DAO, cycle figures open` at 375 light and dark. **16 deleted:** the comparison boards. **241 moved only:** the redrawn lists are taller, so the rows below them moved down; each of those boards equals revision 1395 relative to its own origin, links included. **Page 12:** 2 changed: `Proposals: Cardano Builder DAO` and `Proposal: award, Cardano Builder DAO`.
- **1431 to 1467, one finding from the first renders put right.** At 768 px the three by-source cards stood in three columns too narrow for a source label with its date: the label broke over three lines. From 768 to 1023 px the three cards now stack, each line with its figure at the right. The chain label keeps its date on one line as the group's label does. The same 13 boards of page 18 and 2 of page 12 changed in content (the label text); 241 boards moved only, as the 768 px list grew by 168 px.
- **No link pointed at a comparison board from any other board** (checked on revision 1395 before the first write: 132 links into them, all from the comparison boards themselves; no flow started on one).
- **Links:** "Show the cycle figures" on the 375 px Cardano Builder DAO list, light and dark, now opens that group's own figures board. Before, the light one led to Intersect's `Proposals: cycle figures open` and the dark one had no link.
- **During the second write** the server answered the read-back with a gateway error after all 34 parts had been acknowledged. The writer was run again: it found no board different from the build, read the file back and verified it at revision 1467.
- No component, colour or text style was added or changed. No other page was touched.

### 19.2d The design pass of 21 November 2026 (revision 1469 to 1736)

Ticket [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367): one pass that drew what was specified between 19 and 21 November 2026 and not drawn. The live file read 1469 before it. Revisions 1470 to 1472 were a trial write; 1473 to 1693 the write of the whole file with the guarded writer, read back and verified. Two smaller writes followed, to 1722 and to 1736; they are at the end of this section. The figures and the table below are those of the first write.

- **Whole file:** 1,696 boards (1,527 before). **169 added, 1,477 replaced, none deleted.** Of the replaced: 1,052 changed in drawing, 416 were relinked or renamed only (a text linked to its style by name, or a layer named with its heading level), 9 only moved.
- **Library:** two components added (the Menu variant `items=2, selected=none`, light and dark), none removed, none changed: 214 components. 56 text styles: 27 renamed in place, five added (spec 03, sections 2.2 and 11.2).

| Page | Boards | Added | Changed in drawing | Relinked or renamed only | Moved only | Unchanged |
| --- | --- | --- | --- | --- | --- | --- |
| `00 Read me` | 1 | 0 | 0 | 1 | 0 | 0 |
| `04 Logo family (Ledger)` | 6 | 0 | 1 | 1 | 0 | 4 |
| `06 Components` | 2 | 0 | 0 | 2 | 0 | 0 |
| `07 Shell` | 2 | 0 | 2 | 0 | 0 | 0 |
| `08 Home` | 29 | 0 | 29 | 0 | 0 | 0 |
| `09 Learn` | 45 | 0 | 45 | 0 | 0 | 0 |
| `10 System pages` | 32 | 0 | 32 | 0 | 0 | 0 |
| `11 Library` | 42 | 0 | 6 | 0 | 8 | 28 |
| `12 Prototype` | 114 | 0 | 69 | 43 | 0 | 2 |
| `13 Wallet and account` | 237 | 0 | 33 | 198 | 1 | 5 |
| `14 DRep discovery` | 91 | 0 | 83 | 8 | 0 | 0 |
| `15 Profiles` | 242 | 43 | 154 | 45 | 0 | 0 |
| `16 Activity and governance` | 186 | 0 | 159 | 27 | 0 | 0 |
| `17 Notes` | 255 | 46 | 185 | 24 | 0 | 0 |
| `18 Budget proposals` | 401 | 80 | 254 | 67 | 0 | 0 |
| All | 1,696 | 169 | 1,052 | 416 | 9 | |

Pages `01 Sitemap`, `02 Journeys (low-fi)`, `03 Logo directions` and `05 Foundations` were not written in this write; their 11 boards are not in the rows above. One board of page 05 was replaced in the second write.

**Page 18 and the budget boards of page 12:**

- **80 boards added in 13 families** (section 19.1): AdaStat chosen, list and proposal page; a mandate action in voting, list and proposal page; the stablecoin contract; the unknown cycle and the dropped filter; Intersect's poll shares imported; and the five families of the comment box (adding an image, the three refusals, a comment with headings and an image).
- **Renamed, ids unchanged:** `Proposals: PRAGMA` to `Proposals: Amaru` (1280 light and dark, 375 light and dark, 768 light and 1536 light on page 18; one board on page 12); `Proposals: PRAGMA, cycle menu open` to `Proposals: Amaru, cycle menu open` (1280 light and dark, 375 light); `Proposal: on chain, PRAGMA` to `Proposal: on chain, Amaru` (1280 light and dark, 375 light and dark, 768 light on page 18; one board on page 12). The second entry of `Proposals: group menu open` reads Amaru.
- **Amaru's card** (section 4.3) and logo (section 4.4); the decision widget "How Amaru decided" (section 9).
- **The comment box** on 45 Proposal boards in 12 families, and on `Proposal: respond` and `Proposal: responded` on page 12: Add an image, Preview and the decided hint (section 14.2).
- **"No figure from the group"** on every row that said "No figure in the research"; the line above the Cardano Builder DAO award cards as decided; two more sentences reworded (section 6.2a). No text a visitor reads on pages 18 and 12 contains "the research".
- **Hotspots:** the second `group` hotspot that lay over the first is removed on the list boards and on page 12. On the GovTool-chosen boards the card's on-chain line is a hotspot to the chosen site, and "Open on GovTool ↗" in the proposal header opens the proposal's own action.
- **The shell:** the mobile menu's Home row on `Proposals: navigation menu open`; Notes in the footer; "Sign out / switch wallet"; heading layers named with their level (section 5; spec 03, section 11.2).
- **What it drew on the other pages** is in spec 03, section 11.2 (type styles and shell), spec 04, section 15.11 (Preferences), spec 06, section 16.6 (the automatic option and the picture notice), spec 07, section 16.5 (the treasury info bubble) and spec 08, section 16 (images and Markdown in responses, "Save for only me", the draft status line, note titles on phones).

**The second write (revision 1695 to 1722).** The file read 1694 before it: Penpot's validator session had moved the counter by one with no board changed. Written with the guarded writer, which was told to expect changes on pages 00, 05 and 19 only:

- **Page `19 Budget proposals: languages` added,** with 250 boards in 25 families (section 19.1): the translations [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) asks for, of the change and withdraw states and their ten dialogs, the navigation menu, the lists and pages of the three groups other than Intersect, the on-chain proposal pages and the four placeholders.
- **`00 Read me` replaced** (`82c1ecb9-1507-48ff-9323-458cdc7a8ddd`): its Pages row names page 19.
- **`Foundations — type scale` replaced** on page `05 Foundations` (`68886f90-d1a7-4844-8546-e76203ea78a0`): it prints `title.2xl`, `title.xl`, `title.lg`, `title.md` and `title.sm` in place of `display` and `heading.1` to `heading.4`.
- No component, colour or text style was added, removed or changed. Page 18 is unchanged at 401 boards. The file holds 20 pages and 1,946 boards.

**The third write (revision 1724 to 1736).** The file read 1723 before it, after the validator session at 1722. Penpot's render of `Proposals: Cardano Builder DAO — 375 — light — ja` (`d6d70e68-cf6a-5d33-8acb-d2f643e4d2cb`) showed the intro paragraph running one line, 22 px, past its box and under the button below it. The board was redrawn with room for the paragraph's ninth line, and the 91 boards of page 19 below it moved down with no change in content. The writer was told to expect changes on page 19 only. No board id changed, and nothing else in the file did.

### 19.3 Research

Findings page and dataset of 19 November 2026 (four groups; 109 treasury withdrawals and 36 Info actions on the network at epoch 668). The dataset marks every value verified, reported, derived, matched or unknown. Sources that could not be read are listed in it: the groups' own JavaScript tools (Intersect's polling and voting apps, GovTool's budget discussion, Cardano Builder DAO's portal), Intersect's delivery assurance reports, and the documents the governance actions anchor to.

Research of 21 November 2026, for decisions 35 to 37: whether Amaru has a committee of its own (PRAGMA's and Amaru's sites, the `pragma-org` repositories `amaru`, `amaru-treasury` and `PDRs`, and the anchors of the three Amaru actions, which were read this time; section 4.1a); the published dates of six cycles (section 4.5); and what GovTool's published backend does when a poll response is deleted (`IntersectMBO/govtool-proposal-pillar` at `9a6bdce4`; section 12.2). Nothing was asked of any organisation. For decision 35 as corrected, Amaru's logo files were read on 21 November 2026 from `amaru.global` and from the README of `pragma-org/amaru` (section 4.4); the research on the committee was not redone.

### 19.4 Checks

Run on **revision 1330**: the read-back of the file as it stands after the writes of 20 November 2026 (1240 to 1297, the pass; 1297 to 1299, two boards corrected; 1300 to 1330, three boards corrected and the 233 boards below them on page 18 moved down 48 px with no change in content). The build and the read-back are equal on every board.

| Check | Scope | Result |
| --- | --- | --- |
| Writer's own verification | Whole file | 1,525 boards; 0 boards different from the build; 0 broken component, shape or destination references; 17,913 component instances; 5,601 board links. Only pages 11, 12 and 18 differ from the verified base of revision 1240 |
| Geometry and contrast audit | Whole file (pages 00 to 18, page 03 excluded as before) | 618,484 checks, **0 failed**: containment 205,766; minimum size 205,766; non-overlap 78,858; contrast 128,094 |
| Text fit with the real fonts | Whole file | 119,729 text blocks, **0 failed** |
| Structure (`penpot_audit`) | Whole file | 0 errors, 0 warnings on 247,762 objects |
| Library report | Whole file | 212 components in 42 sets, 46 colours, 51 text styles; 0 findings |
| Links | Whole file | 5,601 links to a board, every one on its own page; 80 "back" actions; 1,392 external links; 0 dead, 0 to another page |
| Penpot's validator | Whole file, in the editor | `debug.validate()` returned `{}`: no errors, at revision 1330 |
| Native renders (Penpot's own renderer) | Every new or changed board: 319 on page 18 and 19 on page 12 | **338 of 338 rendered** at revision 1297; the five boards corrected afterwards rendered again at 1299 and 1330. The 233 boards that only moved were compared with the earlier revision relative to their own origin, links included, and are equal, so their renders stand |
| Rendered text against its box | The same 338 boards, 34,582 text blocks | **None wider than its box. 5 taller by 2 px**: the page title of `Proposal: on chain, Intersect` (four boards) and of the prototype's `Proposal`, a 36 px serif title that contains the ₳ sign, which the title face does not have; the fallback glyph makes the line 2 px taller. Nothing overlaps. 3 boxes are one line taller than their text (a caption on `Proposal: on chain, Intersect` at 375 px): an empty line, not an overflow |
| Looked at, as rendered by Penpot | 15 boards across the four groups, four widths, both themes and three languages | Listed below |
| Clicks in Penpot's viewer | 37 distinct links, on pages 18 and 12, at revisions 1299 and 1330 | **36 of 36 landed** on the destination recorded in the file. Page 18: the Group menu to each of the four groups and back (1280 px; Cardano Builder DAO also at 375 px); a card to the proposal for Intersect, PRAGMA and Cardano Builder DAO; the Proposals menu and its On chain item; the mobile menu's MBOs & Groups (375 px) and Cardano Entities (768 px, dark); Take part at Intersect (opens the external page); View the action on the mandate card (PRAGMA list); Change my response (1280 and 375 px), Review change, Publish change, See the poll result; Withdraw my response, Withdraw response, the pending step, Close; Keep my response (375 px). Page 12: Home to Proposals, the Group menu to each group and back, cards to proposals, the Proposals menu and On chain. **One click could not be run:** View the action on `Proposals — 1280 — light`; headless Chromium's tab crashed on that board on each of three attempts (the viewer of a page with 319 boards crashes it about one time in three). The same link landed from the PRAGMA list, and the link on the Intersect board resolves in the file |

**Found and corrected by the renders:** on the Swahili list at 375 px the new on-chain line wrapped to a second line in Penpot's render where the layout had allowed one (three cards). The line is now given the second line where it only just fits; the Swahili and Japanese lists at 375 px were rewritten (1297 to 1299) and rendered again with no block outside its box. On `Proposals: another governance action view chosen` the cards' on-chain line still showed the 1694.io form although GovTool was the chosen view; the three boards were rewritten (1300 to 1330) and rendered again: the line reads "… · GovTool ↗", and no block is outside its box.

**Boards looked at as rendered:** `Proposals` at 1536 dark and at 1280 light in Japanese; `Proposals: PRAGMA` 1280 dark; `Proposals: AlphaGrowth` 768 light; `Proposals: Cardano Builder DAO` 375 dark; `Proposals` 375 light in Swahili; `Proposal: on chain, Intersect` 1280 light; `Proposal: response published` 375 dark; `Proposal: changing your response` 1280 light; `Proposal: comment drafted` 375 light and the comment box with its hint at 1280 light; the cards of `Proposals: another governance action view chosen` 1280 light at revision 1330; `Poll response: withdraw` 1280 dark; `Proposals: navigation menu open` at 375 light and 768 dark. Before the write, from the generator's own preview: `Proposal: response changed`, `Proposal: response withdrawn` and six of the new dialogs at 1280 light.

Evidence is kept in the project's Files store: the read-back of revision 1330, the generator as written, the audit reports and the 338 renders with their text measurements.

**Checks after the comparison boards, at revision 1338** (read-back of the file as written):

| Check | Scope | Result |
| --- | --- | --- |
| Writer's own verification | Whole file | 1,541 boards; 0 boards different from the build; 0 broken component, shape or destination references; 18,361 component instances; 5,899 links counted by the writer. Only pages 12 and 18 differ from the verified base of revision 1330 |
| Geometry and contrast audit | Whole file (page 03 excluded as before) | 631,764 checks, **0 failed**: containment 210,616; minimum size 210,616; non-overlap 79,510; contrast 131,022 |
| Text fit with the real fonts | Whole file | 122,553 text blocks, **0 failed** |
| Structure (`penpot_audit`) | Whole file | 0 errors, 0 warnings on 253,548 objects |
| Library report | Whole file | 0 findings; no component, colour or text style added or changed |
| Links | Whole file | 5,899 links with a board as destination, 0 dead; the 5,881 that navigate all stay on their own page; 80 "back" actions; 1,408 external links. Each comparison list links to the proposal page of its own version, and back |
| Penpot's validator | Whole file, in the editor | `debug.validate()` returned `{}` at revision 1338 |
| Native renders (Penpot's own renderer) | The 26 new or changed boards: 16 comparison boards, 9 PRAGMA boards on page 18, 1 on page 12 | **26 of 26 rendered** at revision 1338 |
| Rendered text against its box | The same 26 boards, 3,833 text blocks | **None wider or taller than its box**; no box a line taller than its text |
| Looked at, as rendered by Penpot | All 26 | The 16 comparison boards whole (the eight light ones at reading size, the eight dark ones reduced, with the summary cards and the by-source cards of the 1280 dark list at full size); the group card of each of the 10 PRAGMA boards |
| Clicks in Penpot's viewer | 8 links | **7 of 7 run landed**: Version A list to its proposal page and back by the breadcrumb (1280 light); Version B list to its proposal page (375 light); View the action from the Version B list; the DAO's vote on Clarity from the Version A proposal page (375 light, opens the external page); a PRAGMA card to its proposal on page 18 and on page 12. **1 not run:** the breadcrumb on the Version B proposal page at 1280 dark (the browser tab crashed three times before the click, as page 18 has done on earlier passes); the same link is in the file and passed the link check |

**Checks after the logo files, at revision 1395** (read-back of the file as written; 20 November 2026):

| Check | Scope | Result |
| --- | --- | --- |
| Writer's own verification | Whole file | 1,541 boards; 0 boards different from the build; 0 broken component, shape or destination references; 18,361 component instances; 5,899 links counted by the writer. Only pages 12 and 18 differ from the verified base of revision 1338. No labelled logo slot is left in the file; 100 image fills, all on a logo |
| Changed in content, or moved only | The 326 rewritten boards, each compared with revision 1338 relative to its own origin, links included | Page 18: **95 changed, 226 moved only**. Page 12: 5 changed |
| The files in Penpot are the official files | The four image files, read back from Penpot | **Byte for byte equal** to the files fetched from the two sites (SHA-256) |
| Geometry and contrast audit | Whole file (page 03 excluded as before) | 631,664 checks, **0 failed**: containment 210,616; minimum size 210,616; non-overlap 79,510; contrast 130,922 (100 fewer than at 1338: the word "logo" in the 100 slots is gone) |
| Text fit with the real fonts | Whole file | 122,453 text blocks, **0 failed** |
| Structure (`penpot_audit`) | Whole file | 0 errors, 0 warnings on 253,548 objects |
| Library report | Whole file | 0 findings; no component, colour or text style added or changed |
| Links | Whole file | 5,881 that navigate, 0 dead, all on their own page; 80 "back" actions; 18 overlay toggles; 1,408 external links. The same counts as at revision 1338 |
| Penpot's validator | Whole file, in the editor | `debug.validate()` returned `{}` at revision 1395 |
| Native renders (Penpot's own renderer) | The 100 boards that carry a logo file (95 on page 18, 5 on page 12) | **100 of 100 rendered** at revision 1395, each with its image file loaded and decoded before the picture was taken. The 226 boards that only moved are equal to revision 1338 relative to their own origin, so their renders stand |
| Rendered text against its box | The same 100 boards, 16,356 text blocks | **None wider or taller than its box**; no box a line taller than its text |
| The logo, as rendered by Penpot | The group card of all 100 boards at actual size, and one board of each of the ten combinations of file, width and theme at twice the size | The logo is present and whole on all 100 (measured as well: every tile holds the logo's pixels). Readable on both themes at 375, 768, 1280 and 1536 px. Intersect's lettering is about 10 px high at this size and soft, as a 135 × 47 px file must be |

**Found by the first renders:** 54 of the 100 pictures were taken before the browser had fetched the image file, so the tile was empty in the picture. The file was not at fault. The render script now loads and decodes every image before the picture is taken, and all 100 were rendered again.

**Checks after Cardano Builder DAO's figures by source, at revision 1467** (read-back of the file as written; 20 November 2026):

| Check | Scope | Result |
| --- | --- | --- |
| Writer's own verification | Whole file | 1,527 boards; 0 boards different from the build; 0 broken component, shape or destination references; 17,965 component instances; 5,631 links counted by the writer. Only pages 12 and 18 differ from the verified base of revision 1395. No comparison board or band is left; no text on any board says "Version A" or "Version B" |
| Changed in content, or moved only | The rewritten boards of each write, each compared with the revision before relative to its own origin, links included | 1395 to 1431: page 18 **11 changed, 2 added, 16 deleted, 241 moved only**; page 12 2 changed. 1431 to 1467: page 18 **13 changed, 241 moved only**; page 12 2 changed |
| Geometry and contrast audit | Whole file (page 03 excluded as before) | 621,015 checks, **0 failed**: containment 206,683; minimum size 206,683; non-overlap 78,930; contrast 128,719. Fewer than at 1395 because 16 boards are gone |
| Text fit with the real fonts | Whole file | 120,338 text blocks, **0 failed** |
| Structure (`penpot_audit`) | Whole file | 0 errors, 0 warnings on 248,777 objects |
| Library report | Whole file | 0 findings; no component, colour or text style added or changed |
| Links | Whole file | 5,613 that navigate, **0 dead**, all on their own page (page 18: 2,650; page 12: 1,112); 80 "back" actions; 18 overlay toggles; 1,394 external links; no flow starts on a missing board. 94 image fills, all on a logo |
| Penpot's validator | Whole file, in the editor | `debug.validate()` returned `{}` at revision 1467; the file still read 1467 afterwards |
| Native renders (Penpot's own renderer) | The 15 new or changed boards: 13 on page 18, 2 on page 12 | **15 of 15 rendered** at revision 1467, each with its logo file loaded and decoded before the picture was taken. The 241 boards that only moved equal revision 1395 relative to their own origin, so their renders stand |
| Rendered text against its box | The same 15 boards, 2,924 text blocks | **None wider or taller than its box**; no box a line taller than its text. The no-break spaces in the source labels wrap in Penpot as the layout predicts |
| Looked at, as rendered by Penpot | A set across sizes, themes and both pages | At revision 1467: the list at 768 light (by-source cards and award cards), the list at 375 dark (group card with its logo, summary cards) and the page-12 list (group card to by-source cards). At revision 1431, in parts that did not change afterwards but for the no-break spaces in the chain label: the list at 1280 light (group card to award cards), at 1280 dark (group card to charts) and at 1536 light (group card to by-source cards); `cycle figures open` at 375 light, whole; the proposal page at 1280 light (governance outcome to footer) and at 375 dark, whole. **Not looked at by eye:** the proposal page at 768 light and at 1280 dark, `cycle figures open` at 375 dark, the list at 375 light below the summary cards, and the page-12 proposal page; they were rendered and measured |
| Clicks in Penpot's viewer | 15 links: through the Group menu to Cardano Builder DAO and into its proposal page, on page 12 and on page 18 | **14 of 14 run landed** on the destination recorded in the file. Page 12: `Proposals` to the group menu, the menu to Cardano Builder DAO, an award card to the proposal page, the breadcrumb back. Page 18 at 1280 light: the same four; at 1280 dark the award card; at 375 light the menu to Cardano Builder DAO, "Show the cycle figures" to the group's own figures board, an award card there to the proposal page; at 375 dark "Show the cycle figures"; at 768 light the award card. Five of the 14 landed only on a second or later try, because the browser tab crashed before the click, as page 18 has done on earlier passes. **1 not run:** "Open the DAO's vote on Clarity" on the proposal page at 375 light (the tab crashed three times before the click); the link is unchanged from revision 1395 and passed the link check |

### 19.4a Checks for the design pass of 21 November 2026, at revisions 1693, 1722 and 1736

The pass is section 19.2d. These rows cover the whole file, so specs 03, 04, 06, 07 and 08 point here for the boards the same write changed on their pages. The first table is the first write (revision 1693); the second is the second and third writes (revisions 1722 and 1736).

| Check | Scope | Result |
| --- | --- | --- |
| Writer's own verification | Whole file, the read-back of revision 1693 against the build | The guard passed before the write. **Verified at 1693:** 1,696 boards; 0 boards different from the build; 0 broken references; 20,927 component instances; 6,434 links; components 2 added, 0 removed, 0 changed |
| Changed in drawing, relinked or renamed only, or moved only | Every replaced board, compared with revision 1469 | 1,477 replaced: **1,052 changed in drawing, 416 relinked or renamed only, 9 moved only**; 169 added, none deleted (the table of section 19.2d) |
| Geometry and contrast audit | Whole file, **on the build as it was written** (offline, before the write) | 729,602 checks, **0 failed**: containment 243,386; minimum size 243,386; non-overlap 88,738; contrast 154,092 |
| Text fit with the real fonts | Whole file, on the build as it was written | 144,337 texts, **0 failed** |
| Type styles | Whole file | 56 text styles; none named `display` or `heading-1` to `heading-4`; 205 texts on `Desktop / title-lg`; 0 desktop texts linked to a `Mobile` style; 0 boards with more than one text linked to its page-title style; the 76 voter-page `h1` texts linked to `title-xl-mono` (spec 03, section 11.2) |
| Wording, searched on the read-back | Pages 12 to 18 | No text reads "No figure in the research" and none a visitor reads contains "the research" (pages 18 and 12); none reads "while this address delegated" (page 16); none keeps either earlier Markdown hint; the decided hint is on every board with a response or a comment box |
| Geometry and contrast audit, on the read-back | Whole file, the read-back of revision 1693 | 729,602 checks, **0 failed**: containment 243,386; minimum size 243,386; non-overlap 88,738; contrast 154,092. The same counts as on the build |
| Text fit with the real fonts, on the read-back | Whole file, the read-back of revision 1693 | 144,337 texts, **0 failed** |
| Structure audit | Whole file, the read-back of revision 1693 | **0 errors, 0 warnings** on 292,678 objects in 19 pages |
| Library report | Whole file, the read-back of revision 1693 | 46 colours, 56 text styles, 214 components in 42 variant sets, **0 findings**; 0 desktop texts linked to a `Mobile` style; 0 boards with more than one text linked to its page-title style |
| Links | Whole file, the read-back of revision 1693 | 6,416 lead to a board, **0 dead** and 0 to a board on another page; 80 go back; 18 open or close an overlay; 1,533 open a URL |
| Penpot's validator | Whole file, in the editor, run headless | `debug.validate()` returned `{}`, no error. Opening the editor moved the counter from 1693 to 1694 with no board changed |
| Native renders (Penpot's own renderer) | The 1,221 boards added or changed in drawing: 169 added and 1,052 changed | **1,221 of 1,221 rendered**, at revision 1693 and 1694 |
| Rendered text against its box | The same 1,221 boards, 138,661 text blocks | **None wider than its box, and nothing clipped.** 3 taller by 4 px: the Home title in Japanese at 1280 px light and dark and in Chinese at 1280 px, a kind seen on earlier passes. 35 taller by 2 to 3 px: 36 px serif titles that contain ₳ or &, the kind recorded at revision 1330 (section 19.4). 10 boxes a line taller than their text: `Profile: long content` at 375 px light, and "Awarded ₳ 2,162,096. Read from vendor contract…" at 375 px on the on-chain Intersect proposal boards |
| Looked at, as rendered by Penpot | Nine renders | `Proposals: Amaru` at 1280 light and at 375 dark (the logo's gradient draws correctly on both tiles); `Proposal: mandate action in voting` at 1280 light; `Shell — light` (headers, the Proposals menu, the signed-out wallet dropdown, the mobile menus with Home); the voter page at 1280 light (the address in `title-xl-mono`, weight 400); `Proposal: comment with headings and an image` at 375 light; `Timeline: automatic option` at 375 light; `Write a note: only me` at 375 light; `Impact: explanation open` at 375 light. **Not looked at by eye:** the other 1,212 renders, which were rendered and measured |
| Clicks in Penpot's viewer | The two clicks earlier passes did not run (sections 19.4 and 19.5), at revision 1694 | **2 of 2 landed.** "View the action" on `Proposals — 1280 — light` landed on `Governance action (to design) — 1280 — light`. "Open the DAO's vote on Clarity" on `Proposal: award, Cardano Builder DAO — 375 — light` opened `https://www.clarity.vote/organizations/cardano/CBDAORound2` in a new tab |
| The wording tests of the ticket, counted | The read-back of revision 1693 | The decided hint, character for character, on 134 boxes (page 17: 51; page 18: 80; page 12: 3) and no earlier hint; "No figure from the group" 53 times and "No figure in the research" none; the award sentence exact on 15 boards; the treasury bubble's first sentence exact on the three `Impact: explanation open` boards and the page-12 copy; "Sign out" alone only on the login-file variant of the five English `Account menu` boards, where spec 03, section 4.3 keeps it, and "Disconnect" nowhere; no board named PRAGMA; the line under Governance action view exact on 17 boards. "the Research category" on `Proposals: no matches` is a budget category, not the working phrase |

The second write, which added page `19 Budget proposals: languages`, and the third, which corrected one of its boards (section 19.2d):

| Check | Scope | Result |
| --- | --- | --- |
| Writer's own verification, second write | Whole file, the read-back of revision 1722 against the build | The guard passed. **Verified at 1722:** 20 pages, 1,946 boards; 0 boards different from the build; 0 broken references; 23,488 component instances; 6,434 links; no component added, removed or changed |
| Geometry and contrast audit | Whole file, on the build as written and again on the read-back of revision 1722 | 806,474 checks, **0 failed**: containment 270,804; minimum size 270,804; non-overlap 92,908; contrast 171,958 |
| Text fit with the real fonts | Whole file, on the build and on the read-back of revision 1722 | 161,413 texts, **0 failed** |
| Structure audit | Whole file, the read-back of revision 1722 | **0 errors, 0 warnings** on 325,723 objects in 20 pages |
| Library report | Whole file, the read-back of revision 1722 | 46 colours, 56 text styles, 214 components in 42 variant sets, **0 findings**; 0 desktop texts linked to a `Mobile` style; 0 boards with more than one text linked to its page-title style |
| Links | Whole file, the read-back of revision 1722 | 6,416 lead to a board, **0 dead** and 0 to a board on another page; 80 go back; 18 open or close an overlay; 1,533 open a URL. Page 19 has no interaction |
| Penpot's validator | Whole file, in the editor | `debug.validate()` returned `{}`, no error. The session moved the counter from 1722 to 1723 with no board changed |
| Native renders (Penpot's own renderer) | 252 added or replaced boards and two unchanged Foundations sheets: the 250 of page 19, `Read me`, the replaced type scale sheet and the two unchanged sheets of page `05 Foundations` | **254 of 254 rendered**, at revision 1722 and 1723 |
| Rendered text against its box | The same 254 boards, 17,293 text blocks | **None wider than its box. 1 taller:** the intro paragraph of `Proposals: Cardano Builder DAO — 375 — light — ja` ran one line, 22 px, past its box and under the button below it; corrected by the third write. 7 boxes a line taller than their text (placeholders in Japanese and Chinese, two German paragraphs, one Japanese line); nothing clipped |
| Looked at, as rendered by Penpot | Five boards of page 19 | `Proposals: Amaru` at 1280 `ja`; `Proposals: navigation menu open` at 375 `de`; `Poll response: withdraw` at 375 `sw`; `Proposal: response changed` at 375 `zh`; `Proposals: Cardano Builder DAO` at 375 `ja`, where the overflow above was seen. **Not looked at by eye:** the other 245 boards of page 19 |
| Writer's own verification, third write | Whole file, the read-back of revision 1736 against the build | **Verified at 1736:** 20 pages, 1,946 boards; 0 boards different from the build; 0 broken references; 23,488 component instances; 6,434 links; no component changed. One board redrawn and 91 moved only; no board id changed. The corrected board and two Japanese neighbours were rendered again at 1736: 3 of 3, 367 text blocks, none taller or wider than its box; the paragraph ends above the button (looked at; Files id `70a434c16b98427a8e786abb377de5ab`) |

**Totals for the pass.** Native renders: **1,475 of 1,475 boards in the two render batches** (1,221 at revision 1693 and 1694, 254 at 1722 and 1723). These cover 1,473 added or visually changed boards and two unchanged Foundations sheets. After the third write the corrected board and two moved Japanese neighbours were rendered again (3 of 3). Whole-file audits: no failure on the read-back of 1693 or of 1722. Validator: no error at 1693 or at 1722. On record for revision 1736 are the writer's verification and the renders of the corrected board and two moved neighbours; no whole-file audit or validator run, and no render of the other 89 moved boards, is on record for it.

**Evidence** is in the project's Files store, not in the repository. Read-backs: revision 1693, Files id `afd663de834d4df187a7aac8d7446d48`; revision 1722, `c784445c9c9640f6bb1204f14407f71e`; revision 1736, `1ddc2cc2bb3d4327b2c368bed6de7cd0`. Renders of the first write: `3a11111b6abd4e958f7b97e31544c160`, `41ea9e91096540fe8f325f0ec69d0ff8`, `106c9aa26ecb4f35aca55d163aee3b35`, `341949d9a3174c43a4711715058f82e9`, `78f760b6c9f842808400b3ba433f1fca`, `7e3ab6301903427485790cdcf2193a75`, `aa7501f350ec41c69324978a30866fe4` and `1b23b69d381e426fb088cb59933ca751`. Renders of the second write: `f485ff1150414e31aee3503d66c8fe5c`, `0c595318842b4f2f814079e054252269` and `63c16eb7e6f444efb051e467e51e3f06`.

### 19.5 Not checked, and open

- **After the design pass of 21 November 2026 (revisions 1693, 1722 and 1736; section 19.2d).** The entries under this one were written at revision 1467 and are kept as written, except where one says it was changed at 1693 or at 1722. What that pass leaves open:
  - **Check, Darlington:** whether the second refusal of Add an image says "comment" in the comment box (section 16.3, item 31).
  - **The checks on the read-backs, the validator, the renders and the two clicks are done** and are in section 19.4a: 1,475 of 1,475 boards in the render batches rendered (1,473 added or visually changed, two unchanged Foundations sheets), both clicks landed. The paragraph overflow found at 1722 was corrected and re-rendered at 1736. What they leave:
    - **Not looked at by eye:** 1,212 of the 1,221 renders of the first write and 245 of the 250 boards of page 19. They were rendered and measured.
    - **Rendered text taller than its box, left as it is:** 3 texts by 4 px (the Home title in Japanese and in Chinese at 1280 px) and 35 by 2 to 3 px (36 px serif titles with ₳ or &, the kind of the 2 px title below). Nothing is clipped.
    - **Boxes a line taller than their text:** 10 on the boards of the first write and 7 on page 19. A box that is too tall leaves a gap; it hides nothing.
    - **Revision 1736** has the writer's verification and renders of the corrected board and two moved neighbours on record. No whole-file audit or validator run, and no render of the other 89 moved boards, is on record for it.
  - **Historical translation/width gap from revision 1736, updated by #406:** the eight budget families added at 1693 (AdaStat chosen, a mandate action in voting, the stablecoin contract, the unknown cycle, the dropped filter, the poll shares imported). The five image and Markdown families of the comment box are English only too. Page 19 translates the families of the earlier passes, not these 13: no translation of a family this pass added is drawn, on this page or on any other (the automatic option, `Review: new picture`, and `Write a note: only me` and `Edit note: only me` among them; specs 06 and 08). #406 has published 870 unreviewed language-draft boards (174 scoped #367 sources × five languages) at the existing source widths/themes on new review pages 20–24. Native rendering and changed-board text fit have passed after the revision-1933 footer correction; final whole-file checks and the native validator gate remain pending. These review boards intentionally have no prototype interactions; community language review remains open. See [the #406 completion record](406-design-cleanup-completion.md). No missing English 1536 px source board is claimed as created.
  - **Page 19 is light only, at 1280 and 375 px,** with no links, and every translation on it is an unreviewed draft for community reviewers. On 26 November 2026 its twenty governance-action list/action placeholders were replaced by designed translated boards, keeping their ids; [spec 14, section 13](14-governance-actions.md#13-evidence-and-open-limitations) records the verification. What it leaves in English is listed in section 19.1.
  - **English strings on existing translated boards (corrected by #406):** "Signature · no fee" on the 11 translated `Poll response: review` boards of page 18; "Show the cycle figures" on the five translated `Proposals — 375 — light` boards. Both were found and left unchanged in the earlier pass (counts read again at 1736); #406 has corrected these scoped labels. Community wording review remains open.
  - **The helpers that draw the mobile menu and the text box write English** unless a board relabels them. The boards of page 19 relabel them, so the menu rows, the hint and "Add an image" are translated there. The record of the pass also says the translated boards of page `17 Notes` show the hint and "Add an image" in English; a search of the read-back of 1736 finds neither string on any of the 525 boards named with a language, because no translated note board draws a response box. What is owed is the translated board, not a correction to one. #406 has published 870 unreviewed language-draft boards (174 scoped #367 sources × five languages) at the existing source widths/themes on new review pages 20–24. Native rendering and changed-board text fit have passed after the revision-1933 footer correction; final whole-file checks and the native validator gate remain pending. These review boards intentionally have no prototype interactions; community language review remains open. See [the #406 completion record](406-design-cleanup-completion.md).
  - **CJK mono-face debt corrected by #406:** mixed Japanese/Chinese labels such as "37 件施行" now use the appropriate CJK face rather than Source Code Pro. This closes the font assignment debt, not community language approval.
  - **Terminology debt corrected by #406:** the inconsistent German and Vietnamese treasury-withdrawal terms recorded in the earlier pass have been normalized. Community review of the chosen wording remains open. Awkward voter-link wraps and English "Page" inside some compound pagination labels remain nonblocking draft-review notes, not a claim of fully localized production UI.
  - **Sample figures:** the stablecoin contract's milestones and amounts, the two poll shares, and the whole of the mandate action in voting are invented and labelled so. A real stablecoin contract, a real imported poll result and a real mandate action in voting are not drawn.
  - **The image in a rendered comment is a placeholder tile,** not a picture.
  - **Amaru's logo:** no brand or press page states terms of use for it (section 4.4). It is shown on the basis of decision 40.
  - **#406 library consolidation, revision 1933:** 13 equivalent Header/Footer pairs consolidated; six distinct variants retained. See [the #406 completion record](406-design-cleanup-completion.md).
  - **#406 heading annotations, revision 1933:** 1,928 scoped layer-name/screen-reader metadata changes; hidden labels are implementation annotations, not accessibility-test evidence. See [the #406 completion record](406-design-cleanup-completion.md).
  - **Confirmed, Darlington (22 November 2026):** the info bubble's icon at 20 px, as drawn: "looks good" (spec 03, section 11.2).
  - **#406 drawn, revision 1933:** the retained withdrawn response and Preferences dialogs with GovTool or AdaStat selected. The governance action page and its own GovTool call to action (#361) remain not drawn. Withdrawn-response display remains conditional on deployed GovTool support (section 12.2). See [the #406 completion record](406-design-cleanup-completion.md).
  - **No independent design review** of the boards of this pass, and Darlington has not seen them.

- **The logos were looked at** on 100 of the 100 boards that carry a file (section 19.4); the rest were rendered and measured. They were not checked on a high-density screen: Penpot's renderer draws at one device pixel per px.
- **The Cardano Builder DAO boards are English only**, as before: lists at 1280 light and dark, 375 light and dark, 768 light and 1536 light; the proposal page at 1280 light and dark, 375 light and dark and 768 light; no 768 or 1536 dark, no translation. The source labels ("On chain · read …", "… own report · read …") and "No figure from the group" ("No figure in the research" until revision 1693) have no translated drafts on page 18. Since revision 1722 the group's list and its award page are drawn in the five other languages on page 19, light, at 1280 and 375 px (section 19.1); the dark theme, 768 px and 1536 px are still English only.
- **Specified on 21 November 2026:** the link to the related organisation on the group card (section 4.1a) is drawn since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)), and the boards say "No figure from the group" since then (section 6.2a, rule 5). **#406 drawn at revision 1933:** the retained "Withdrawn" response under "responses by DRep" (section 12.2; it is shown only if GovTool's deployed service returns withdrawn responses, which its published code does not). The stale boards need no change: only what sets the state changed (section 6.5).
- **Figures by source are drawn for one group.** The rule of section 6.2a is general, but only Cardano Builder DAO has figures of its own in the research. A group with a figure for every metric, or with a difference larger than a rounding, is not drawn.
- **Round 1 only has a list**, the cycle the Cardano Builder DAO boards show. Round 2's figures appear in the by-source cards and on the proposal page, not as a list of their own.
- **Which of the group's pages states each of its figures** is not recorded in the research beyond what section 16.2b quotes; the boards say "Cardano Builder DAO's own report" and name the KPI dashboard where the research names it. The build needs the URL per figure (section 6.2a).
- **One read date for both sources.** The chain and the group's pages were read on the same day, so every label carries 19 November 2026. Two different dates in one card are not drawn.
- **One click not run, and five boards or parts not looked at by eye,** at revision 1467 (section 19.4). The click was run at revision 1694 and landed, as did "View the action" on `Proposals — 1280 — light`, not run at revision 1330 (section 19.4a). The five boards or parts are still not looked at by eye.
- **Not looked at one by one:** the other 322 of the 338 rendered boards. They were rendered and measured, not inspected by eye.
- **The 2 px title** above is left as it is: it comes from a glyph the title face lacks. The build should make sure the ₳ sign is in the title font or its fallback is metric-matched.
- **Languages.** Until revision 1722 the change and withdraw states, the ten new dialogs, the mobile menu, the three other groups, the on-chain proposal pages and the placeholders were in English only. Since then each is drawn in German, Swahili, Vietnamese, Japanese and Simplified Chinese on page `19 Budget proposals: languages`: 25 families, 250 boards, light, at 1280 and 375 px (section 19.1). The Markdown hint under the comment box is in English on every board of page 18 and translated on the proposal boards of page 19. All translations are unreviewed drafts. Still English only: these families in the dark theme and at 768 and 1536 px, and every family the pass of 21 November 2026 added (the first entry of this list).
- **Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)), and no longer open:** a filter the chosen group does not have being dropped with a notice (section 3, rule 7); an unknown cycle falling back (rule 6); a board with a stablecoin contract, with sample figures (section 8.4); a rendered comment that uses Markdown headings, a nested list and an image, and the "Add an image" control in the comment box (section 14.2); the "Not imported yet" poll shares filled in, with sample figures (section 9); a mandate action that only GovTool can act on, with its call to action, and AdaStat chosen as the governance action view (section 8.3); the new header and footer on every page (section 5). This entry listed all of them as not drawn until then.
- **Change and withdraw in the prototype** are linked on page 18 at every drawn size; the page-12 prototype keeps the first response only.
- **Not tested:** what Intersect's deployed poll service accepts for change and delete; whether GovTool accepts long Markdown comments; the participation URL beyond loading it once on 19 November 2026.
- **Not checked:** 320 px, 200% zoom, right-to-left, keyboard order and screen-reader output (a design file cannot show them); contrast is checked on the drawn pairs only.
- A second hotspot named `group` lay over the first on the list boards (same destination). Removed at revision 1693, on the list boards and on page 12.
- The validator session in the editor moves the file's counter by one with no change to any board, as on earlier passes: the file can read one revision above the last write. In the pass of 21 November 2026 it read 1694 after the first write (1693) and 1723 after the second (1722).
- **During the last write** the Penpot server answered one request with a gateway error and the write stopped with 236 boards of page 18 removed and 7 put back. The writer was run again and completed; the read-back at 1330 equals the build on every board. For a few minutes page 18 was incomplete.

[f-page]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/app/%5Blocale%5D/proposals/page.tsx
[f-page-params]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/app/%5Blocale%5D/proposals/page.tsx#L26-41
[f-page-stale]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/app/%5Blocale%5D/proposals/page.tsx#L122-130
[f-detail]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/app/%5Blocale%5D/proposals/%5Bproposalid%5D/page.tsx
[f-filter]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/components/molecules/ProposalFilter.tsx#L100-123
[f-sort]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/components/molecules/ProposalSort.tsx#L56-69
[f-pollvotes]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/hooks/usePollVotes.ts#L14-70
[f-pollreq]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/services/requests/getBudgetDiscussionPollVotes.ts#L9
[f-voting]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/components/proposals/VotingSection.tsx
[f-comments]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/components/proposals/ProposalComments.tsx
[f-menu]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/components/molecules/VoltaireMenu.tsx#L46
[f-dl]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/frontend/src/components/molecules/ProposalDownloadButton.tsx
[b-ctl-list]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/actions-proposals/actions-proposals.controller.ts#L17-36
[b-ctl-fresh]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/actions-proposals/actions-proposals.controller.ts#L38-46
[b-svc-list]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/40888d98c3229823b4d87eb37dcdc0a028833bfd/backend/src/actions-proposals/actions-proposals.service.ts#L58-129
[t359]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/359
[t360]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/360


### Related recipient scope — #362, 26 November 2026

[Spec 15 sections 12–13](15-mbos-and-groups.md#13-completion-coverage-and-evidence--26-november-2026) adds ordinary own-project recipients, administrators and combined roles to MBOs & Groups. This does not replace S09 process/cycle/decision semantics. A recipient is not automatically an S09 funding-process owner. Keep treasury origin, approval process, administrator and recipient as separate associations to one canonical award; never count an upstream allocation and downstream award twice as recipient income. Recipient proposal/payment/delivery summaries link to established records, not new voting widgets. TxPipe is an explicitly unverified design example; fictional combined-role figures are not research. Catalyst remains future support. No application integration is asserted by this cross-reference.
