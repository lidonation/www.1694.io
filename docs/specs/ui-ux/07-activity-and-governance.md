# 07 — Activity, governance context and GovTool handoffs

Design specification for [#241](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/241). **Design only:** this document does not implement or validate the application.

| | |
| --- | --- |
| Ticket | [#241](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/241), [#458 Impact redraw](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/458) amendment |
| Status | Impact redraw #458 verified at Penpot revision 3089; source, rendered critique and limits in section 21.5. Votes redraw #453 verified at Penpot revision 2700; source, prototype and limits in section 20.5. #454 fixture prototype locally verified; native state and sign-off evidence in section 23. Darlington approved the three position rules on 30 November 2026. Timeline redraw (#443), 29 November 2026: section 22 records the design-source verification. Server locator contract recorded in section 20.4 (#452); #331 UI consumption remains separate. Ready for documentation review; design approval and the recorded open checks remain pending |
| Close-out | Design closed by Darlington on 5 December 2026 at Penpot revision 3347. He accepted reduced coverage: dark and 768 px boards for the main states only; rationale dialogs, the handoff sheet and error states in English only (as for #238). Keyboard, screen reader, native translation review, explorer path patterns and threshold rules against live data move to [#243](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/243) and [UI Build 8.19](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/337) |
| #241 close-out | Six board defects corrected in Penpot revisions 3347 to 3353 on 5 December 2026; section 24. #241 closed with the coverage as drawn |
| #551 amendment | Shared activity parts implemented in the optimized library at revision 37; current Home/Timeline relinked in the main file at revision 3345. Design-only MR !851; full-file verification gates remain open. See [the #551 contract](551-pulse-library-contract.md) |
| #551 code baseline | `release/2.0.0` at `58797401`; design-only authoring/checks. Historical application verification below is not re-run or replaced |
| Code baseline (#458 redraw) | `release/2.0.0` at `fdbda9e6a7485fe6d844d0f07e654722fdf59fd2`, fetched again before final push on 30 November 2026; design/evidence only |
| Review baseline | Tally amendment: 29 November 2026, Penpot 2245 to 2355 and remaining-page completion 2387 to 2397 (section 18.1); native renders and limits in section 18. Historical documentation review: 22 November 2026 against the revision-1736 read-back. Neither docs-only pass validates application behaviour; design approval and other open checks remain pending. Timeline redraw (#443): native read-back 2494, 19 representative font-verified renders, full offline checks on 92 Timeline boards; section 22. |
| Target | Branch from and merge into **`release/2.0.0`** |
| Code baseline (historical) | `release/2.0.0` at `9cb4b8a787a892185c55c44238a005fe338fc5f7`, read on 19 November 2026 |
| Code baseline (#439 amendment) | `release/2.0.0` initially at `c3eb96c94b5c4c1ba9697a37774de6924fbc2229`, reconciled with `f98d63c` (including #329 and #438) on 29 November 2026 for #439. API calculator, types and implementation note inspected. Remaining-page correction rebased onto `8332de82e7f40b3cc714770b3204d0517604a4a6` on 29 November 2026, preserving the later Timeline and Votes amendments; no application package changed or validated |
| Code baseline (#443 amendment) | `release/2.0.0` initially at `73cecf696d5adc363ef3a662adbef37466e1f451`, rebased onto `8c721e5f6af99c90503e669d5d70137a147d238b` before opening the MR on 29 November 2026; design-only correction, no application behaviour validated |
| Code baseline (#454) | `release/2.0.0` at `73cecf696d5adc363ef3a662adbef37466e1f451`, fetched again before MR creation on 29 November 2026, then reconciled without rewriting history with `8c721e5f6af99c90503e669d5d70137a147d238b`. Design/prototype files only; no application package changed or validated |
| Code baseline (#453 redraw) | `release/2.0.0` at `0e2b563473dbce344015daa0d324d9e370b1dcb3`, fetched before checkout and again before MR creation on 30 November 2026. Design sources, standalone fixture and checks only; application unchanged |
| Code baseline (#452 locator) | `release/2.0.0` initially at `a67c32ea0a9631712b038aad3b6e0c1d735e36c4`, reconciled with `4fecd3c69c52490e42a86d5351d012a0bd2c8db2` before first push, 30 November 2026. Section 20.4 records the implemented server contract, not built Votes-tab acceptance |
| Dependencies | [01 — brief](01-redesign-brief.md), [03 — system and shell](03-design-system-and-shell.md), [04 — wallet, ownership and preferences](04-wallet-and-ownership.md), [05 — discovery](05-drep-discovery.md), [06 — profiles](06-profiles-and-metadata.md) |
| Decisions | Darlington reviewed the boards on 19 November 2026 and answered the eight open questions; they are recorded in section 12. Two of the answers were read in the way stated there: which rows are muted was settled on 21 November 2026 (section 5.1), and row 5 of section 12 says where the other, AdaStat, stands |
| Design source | Penpot `1694.io 2.0`, read back at **revision 768**, pages `16 Activity and governance`, `15 Profiles`, `13 Wallet and account` and `12 Prototype`; historical references and evidence in section 14. Page 16 tally amendment at **revision 2355**; remaining pages corrected at **revision 2397**, 29 November 2026: sections 18 and 18.1; Timeline redraw (#443) verified at **revision 2494**, section 22 |
| Amended | 19 November 2026, with [spec 08](08-notes-and-publishing.md): section 15. Where a note on the timeline leads, who may see it, and the note side of the rationale path. No board on page 16 changed. On 21 November 2026, design pass [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367): the treasury info bubble on `Impact: explanation open` opens with the decided sentence and ends with the line that the cards and the list can differ, which is also the caption under Votes by type of action. Penpot revision **1693**. Section 16.5. On 29 November 2026, design pass [#329](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/329): the Timeline tab checked against the timeline API; five decisions by Darlington and the rules that follow from them. Boards read at Penpot revision **2245**; no board changed. Section 17. On 29 November 2026, #439 applies Darlington's four tally decisions to sections 7.2 and 10 and records revision **2355** in section 18 |

Paths are relative to `frontend/src/` unless stated. Requirements are proposed build behaviour unless explicitly identified as existing. Sample figures on the boards (votes, tallies, thresholds, dates) are illustrations, not data.

## 1. Scope and boundaries

A visitor can read what a DRep did, epoch by epoch, check a voting record against the governance actions it belongs to, and see what a delegation counted in. Each governance action is described by one reference card wherever it appears, and every link that leaves 1694.io says where it goes.

- **#241 (this document):** the Timeline and Votes tabs of a DRep profile, the Impact tab of a voter page, the governance reference card, the tally shown for each voting body, the external handoff pattern, and the owner's entry points for adding a vote rationale or turning a note into one.
- **#240:** the profile and voter frames these tabs sit in (spec 06). This document changes one label there: the voter tabs read **Overview · Impact** (section 3).
- **#238:** signing in, ownership and the transaction states. Publishing a rationale ends in a transaction and reuses those states; it does not define new ones.
- **#242:** notes: reading, writing, visibility, the Notes tab and the note editor. This document draws a note only as a timeline entry and as the source of a rationale (section 9).
- **#245:** budget proposal pages. They reuse the handoff rules in section 8.
- Site preferences, including the block explorer every "View transaction" link follows, are specified in [spec 04, section 15](04-wallet-and-ownership.md#15-site-preferences).
- Voting itself stays on GovTool. Nothing here lets a DRep cast a first vote on 1694.io.

## 2. Current implementation: facts and gaps

| Area | What the inspected source does | Design implication |
| --- | --- | --- |
| Timeline route | `app/[locale]/dreps/[drepid]/timeline/page.tsx`; `components/molecules/DrepTimeline.tsx` groups activity by epoch and loads further epochs with a cursor (`hasNextPage`, `nextCursor`) | Keep the epoch grouping and the load-more model; say how much each load adds and where the record starts |
| Timeline filters | `components/molecules/DRepTimeLineFilters.tsx` offers Voting Activity, Delegations and Notes behind a filter icon and writes `?category=va,d,n` | Keep the URL parameter. The three choices become visible toggle chips; the URL alone decides what is shown |
| Delegation entries | `components/molecules/BundledDelegations.tsx` groups delegation changes; single entries link the address to its voter page | Keep bundling for busy days; state joined, left and net stake in words |
| Transaction links | `DrepTimelineDesktop.tsx`, `DrepTimelineMobile.tsx`, `DrepDelegatorCard.tsx`, `voters/VoterDelegationHistory.tsx` and the profile success page build `${urls.cexplorerUrl}/tx/{hash}` from `NEXT_PUBLIC_BASE_URL_EXPLORER` | One explorer link builder for the whole site. Default becomes Cardanoscan and the reader's preference decides (section 8, spec 04 section 15) |
| Governance action links | `components/atoms/ViewExternalGovAction.tsx` shows "View Action on: Govtool · ADASTAT" as small text links to `{govToolUrl}/governance_actions/{id}#{index}` and `{adaStatUrl}/governances/{hash}{index}` | Keep both destinations. Each link names its destination, ends with ↗ and opens a new tab |
| Votes route | `app/[locale]/dreps/[drepid]/votes/page.tsx` titles the page "Voting History", reads `?page=` and asks `useGetDRepGovActionsVotesQuery` for 10 items a page; empty reads "No governance actions found related to this DRep." | Five per page (decided). Loading, empty, nothing-matches and failed become four different states |
| Vote card | `components/dreps/votes/GovActionVoteCard.tsx` shows the action, the vote and a collapsed "Details & Rationale"; a failed fetch reads "Failed to load vote rationale." | The reference card of section 7. A missing rationale file does not hide the vote |
| Actions not voted on | Not established: the votes query was not traced to the backend, and nothing in the page lists an action the DRep did not vote on | Listing them needs the set of actions the DRep could have voted on. **New API data** (section 12) |
| Tallies | Not shown beside a DRep's vote today | Per-group tallies and thresholds are **new API data** (section 7.2) |
| Rationale | `components/molecules/VoteRationaleModal.tsx` has a view and an edit mode. Edit is one text field and the note "Confirming means resubmitting your vote(same choice) with this rationale"; it builds CIP-100 metadata and opens `SubmitMetadataModal`. `components/atoms/DrepVoteTimelineCard.tsx` shows "Add Rationale" to the vote's owner | Rationale stays on 1694.io (decided). The steps become explicit: source, text, review, transaction. A note can be the source (section 9) |
| Voter impact | `app/[locale]/voters/[voterId]/impact/page.tsx` pages through `useGetVoterGovActionsQuery` and reuses `DrepVoteTimelineCard` | The same reference card, with the DRep who cast the vote named on it |
| Voter tabs | `components/voters/VoterDashboardTabs.tsx` labels them Profile and Impact | **Overview · Impact** (decided): a voter page is not a profile |
| Remembered tab | `components/atoms/DrepTabGroup.tsx` writes the last tab to local storage (see spec 06) | The URL alone decides the tab. Preferences never store a tab or a filter |

## 3. Route mapping and navigation

Routes are shown without their locale prefix. The locale and the site's network are preserved in every internal link.

| Route | Use | State carried in the URL |
| --- | --- | --- |
| `/dreps/[drepid]/timeline` | Timeline tab | `category` (any of `va`, `d`, `n`; none means all three), and `cursor`, the newest epoch of the last page loaded, once older activity has been loaded (section 17, item 2) |
| `/dreps/[drepid]/votes` | Votes tab | `page`, `vote`, `actionType`, `status`; a Timeline target uses `action=<canonical gov_action1 ID>#action-<ID>` and is resolved to its current page (section 20). Filters remain shareable and Back restores them |
| `/voters/[voterId]/impact` | Voter Impact tab | `page`, and the DRep filter |
| `/voters/[voterId]` | Voter Overview tab (spec 06) | — |

- Profile tabs: **Profile · Timeline · Votes · Delegators · Notes** (spec 06). Voter tabs: **Overview · Impact**. Spec 06 section 3 already names them this way; the page 15 voter boards read "Profile" until revision 722 and now match. Below 768 px the two voter tabs stay a tab row; the five profile tabs become the "Section" select of spec 06.
- A tab is a link with `aria-current`, so each tab is its own page: the DRep's name (on a voter page the shortened stake address) is the `h1` on every tab, and the tab's name is an `h2` that is not drawn (spec 03, section 2.2.1; decided 20 November 2026). Opening a shared URL shows the tab, filters and page in that URL, never a remembered one.
- Changing a filter resets `page` to 1. "Rationale and tally" on a timeline vote opens the Votes tab at that action.
- No new routes are added by this ticket. The rationale steps are dialogs over the Votes or Timeline tab.

## 4. Timeline

Boards `Timeline …` on page 16.

1. **Source line.** A badge names the chain and network ("Source: Cardano mainnet"), followed by the epoch and when the record was last updated (when the API has no update time: section 17, item 1). On the preview site the badge reads "preview testnet" and the Preview label sits beside it.
2. **Filters.** "Show" and three toggle chips: Votes, Delegations, Notes. A chip that is on carries a check mark and a heavier outline, so it does not depend on colour. All three are on by default.
3. **Epoch groups, newest first.** Each group has the epoch number (an `h3`), its date range, "Current epoch" where it applies, and the count of events, a bundle counting each of its members (section 17, item 3). Epochs with nothing in them collapse to one line ("Epochs 592 to 591 · no activity").
4. **Entries.** From 768 px the date sits in a left column beside a rail; below, it sits above each entry.

| Entry | Origin label | What is shown |
| --- | --- | --- |
| Vote | "Vote · on chain", with the time in UTC or local time per the reader's preference | The compact reference card (section 7.3) |
| Note | "Note · written by the DRep, not on chain" | Title, the first lines, "Read note". Tinted and barred so it cannot be taken for a chain record. **Kept as drawn** (decided). The owner also sees "Use as vote rationale" (section 9) |
| Delegation | "Delegation · on chain" | "New delegator", "Delegator left", "Delegated stake increased" or "Delegated stake decreased"; the stake address; the amount with its sign; one line saying where from, where to, or the stake now (section 16.2); "Voter page" |
| Several delegations in a day | "Delegation · on chain" | "14 delegation changes", joined, left, net stake and how many changed stake, "Show all 14", which opens the rows in place (section 16.2) |
| Profile | "Profile · on chain" for registration, retirement and metadata updates, with "View transaction ↗"; "Profile · 1694.io record, not on chain" for a claim | One line each |

5. **Older activity.** "Load older activity" adds whole epochs, at least 20 events at a time, and says which epochs are showing (section 17, item 6). At the first epoch the list ends with "Start of the record. This DRep registered in epoch 507." A link shared from further back offers "Load newer activity" and "Back to latest".
6. **The side column** (beside the list from 1024 px, after it otherwise; section 16.1). First **Reading this timeline**, closed by default: opened, it says which entries are chain records, which are the DRep's own words, and where governance action titles and links come from. Under it **Activity in numbers**.

Notes on the timeline follow #242's visibility rules: a note the reader may not see is not listed and not counted. That filtering is specified in [spec 08, section 4](08-notes-and-publishing.md#4-who-can-read-what) and is decided on the server from the signed-in session (section 15 below).

The Timeline of an automatic option (Always abstain, Always no confidence) shows delegation entries only: no votes, notes or profile entries, and no Show chips (decided by Darlington, 21 November 2026). What it shows and leaves out is in [spec 06, section 16.4](06-profiles-and-metadata.md#164-automatic-options-three-tabs-and-what-the-timeline-shows).

## 5. Votes

Boards `Votes …` on page 16.

1. **Source line**, as on the timeline.
2. **Voting record.** One sentence ("41 votes on 46 governance actions"), one bar, and four counted labels: Yes, No, Abstain, Did not vote. A side card from 1024 px, above the list below. The profile's Participation figure counts the governance actions that closed while the DRep was registered, labelled "since registration" (decided 21 November 2026; [spec 06, section 15.7.1](06-profiles-and-metadata.md#1571-participation-since-registration)). This card's sentence and its four counts take that same window and count closed actions only, so they equal the profile's participation figures; the list below still lists open actions the DRep can vote on, which are not in the count (decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); it follows his "scoped numbers to their since registration"; section 12, row 10). Label the card **"Closed actions · since registration"**. Its sentence, bar and four counts are **unfiltered**: changing `vote`, `actionType`, `status` or `page` changes the list and result count only. Closed-while-registered excludes retirement gaps; unavailable registration history is not a zero record (section 20).
3. **Filters.** Three selects: Vote (All votes, Yes, No, Abstain, Did not vote / not voted yet), Action type, Status. They sit in a row from 768 px and stack below. The absent-vote option uses the existing `did_not_vote` value for both open and closed actions (section 20).
4. **The list.** One full reference card (section 7) per governance action, newest first, **five per page** (decided), with the Pagination component ("Page 1 of 10 · 5 per page"; Previous and Next only below 768 px).
5. **Where this comes from.** A side card: votes and action IDs from the chain; titles and rationales from each action's and each vote's own metadata, shown as published; tallies and thresholds per voting body; where an action opens.

### 5.1 Governance actions the DRep did not vote on

Decided on 19 November 2026: they are listed, in the same list and order as the votes, so the record shows what was missed as well as what was cast.

- A not-voted row has an outlined badge with a hollow mark. A known-open action reads **"Not voted yet"**; a known-closed action reads **"Did not vote"**; if status is unknown it reads **"No vote recorded"** without implying whether voting is still open. Every voted badge is filled. Shape and words, not colour alone, distinguish the forms (section 20).
- The row is drawn muted, with colour roles the design system already has ([spec 03, section 2.1](03-design-system-and-shell.md#21-colour-roles)): the card is on `surface.sunken` in place of `surface.raised`; text and marks are `text.secondary` in place of `text.primary` and of the four status colours; badge fills and tally bars are `border.subtle` in place of the status fills, and in the bars No is an outline. Voted rows stay at full strength. Links keep `action.primary` so they still read as links.
- It has no vote date or rationale block. Known-open copy is "This DRep has not voted on this action yet. Voting is still open." Known-closed copy remains "This DRep did not vote on this action." Unknown status says "No vote is recorded for this DRep on this action. The action’s status is unknown." Type, status, ID, tallies and links stay present.
- **Which rows are muted, and how: decided, 21 November 2026.** Darlington's words on 19 November were "List them and maybe greyscale treatment of the voted on ones", and the boards mute the not-voted rows instead. Asked on 21 November whether to mute the not-voted rows, as drawn, he answered: "I was suggesting greyscale as a way to achieve a muted state, but you can make a recommendation." What follows is the assistant's recommendation, recorded under that go-ahead; it is not his own wording.
  - The rows where the DRep did not vote are the muted ones, as drawn. Voted rows are never muted.
  - Muting uses the design system's muted text and border tokens, not a greyscale filter, because the rows carry almost no colour and a filter makes contrast hard to guarantee in both themes. Spec 03 has no role called "muted"; the muted roles are the ones "as drawn" uses, `text.secondary` and `border.subtle`, on `surface.sunken`. The description above and the generator that drew the boards (`_muted` in `activity.py`, the build read back at revision 768) agree on those three roles. The live boards were not opened again for this amendment.
  - Muted rows must still meet this spec's contrast minimum for text, 4.5:1 against its surface (section 11), in both themes. Calculated from the hex values in spec 03, not measured on a built page: `text.secondary` on `surface.sunken` is 6.1:1 light and 8.8:1 dark, and on a `border.subtle` badge fill 5.3:1 light and 6.2:1 dark.
  - No row is switched the other way, so the build needs no setting for it; `MUTE_ROWS` in the generator stays at `notvoted`.
- **Row order.** A not-voted row is placed in the list by the governance action's submission time; a voted row keeps its vote time. It is one list in one order, newest first. Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); recorded in [#319](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/319) (section 12, row 13).
- The count line and the pager count governance actions (46), not votes (41).
- A not-voted row appears only for an action the DRep could have voted on: the action was open while the DRep was registered. An action that expired before registration is not a missed vote. Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): what counts is being registered, not "active" (the earlier wording here was "registered and active"); a DRep that retired and registered again has one record covering every period it was registered, and an action that was open only while it was retired is not a missed vote ([spec 06, section 15.7.1](06-profiles-and-metadata.md#1571-participation-since-registration), item 6). This rule and the data for it are in section 12.
- The voter Impact list does not show not-voted rows: a vote that was not cast counted nobody's delegation.

### 5.2 The owner

The profile's owner sees a band above the filters: "Voting happens on GovTool", with "Open GovTool ↗". On a vote of theirs that has no rationale, while the action is still open, the card offers **Add rationale** (section 9).

## 6. Voter Impact

Boards `Impact …` on page 16, inside the voter frame of spec 06 with **Impact** selected.

- An `h2`, "Votes this delegation counted in" ("Votes your delegation counted in" on your own page), which names the tab, and one sentence saying what that means: governance actions voted on by the DReps this address delegated to, while it was delegated to them.
- A DRep filter and the count ("37 governance actions · 3 DReps"); a "By DRep" summary card with the current DRep marked.
- The same full reference card, with the DRep who cast the vote named and linked on it and "While delegated to …" under the name. Rationale is not repeated here; it is on that DRep's Votes tab.
- Delegated to an automatic option: a band explains that the stake is counted as Abstain (or No confidence) on every action and that nobody casts those votes; cards read "Counted as Abstain".
- Never delegated, no votes counted yet, loading, failed, stale and reference-missing are separate states (section 10).
- **Amended 30 November 2026:** section 21 changes the layout of the side column, the loading state, the vote card, the count and the automatic option, and adds states. Where it differs from this section or from a board, section 21 applies.

## 7. The governance reference card

One card describes a governance action wherever it appears. It is a composition of library parts (Badge, Link, Button), not a single component, because its content varies too much for one variant set. Sheet `Governance reference and handoff` on page 16 draws every form.

### 7.1 Full card (Votes, Impact)

In reading order: the labels (vote, type of action, status of the action) with the vote's date and epoch; the action's title; its ID, shortened, with a copy button that copies the whole ID; the tallies (7.2); the rationale, or its absence; the links out.

| Label | Values |
| --- | --- |
| Vote | Voted Yes, Voted No, Abstained, Counted as Abstain (automatic option), Did not vote |
| Status of the action | Voting open until epoch N, Ratified, Enacted, Expired, Dropped, Status unknown |
| Type of action | Treasury withdrawal, Parameter change, Hard fork, Committee update, New constitution, No confidence, Info action, Type unknown |

Every label is a word with a mark. Yes, No and Abstain differ by mark shape as well as colour.

### 7.2 Tallies: one row per voting body that votes on that type of action

Decided on 19 November 2026: the card shows the tally of DReps, stake pools and the Constitutional Committee, but **only the groups that vote on that type of action**, each against its own threshold. A group that does not vote on it is left out. It is never drawn as an empty or zero bar.

| Type of action | DReps | Stake pools | Constitutional Committee |
| --- | --- | --- | --- |
| Motion of no confidence | Counted | Counted | Does not vote |
| Committee update (members, threshold or terms) | Counted | Counted | Does not vote |
| New constitution or guardrails script | Counted | Does not vote | Counted |
| Hard fork | Counted | Counted | Counted |
| Parameter change (network, economic, technical or governance group) | Counted | Does not vote | Counted |
| Parameter change touching a security-relevant parameter | Counted | Counted | Counted |
| Treasury withdrawal | Counted | Does not vote | Counted |
| Info action | Counted | Counted | Counted |

The table is the ratification table of CIP-1694 (section "Ratification", thresholds P1–P6 and Q1–Q5), read from the copy of the CIP in the repository's design sources on 19 November 2026.

- **Each row** is the body's name, one sentence ("58.4% Yes · 41.6% No · threshold 67%"), then a decorative bar with the threshold marked on it. The sentence comes first so the figures do not depend on reading the bar. It is two messages joined by " · ": the figures (or "Tally unavailable"), then the threshold. The bootstrap sentence replaces both.
- **Yes and No use the same denominator.** They are the API's ledger-ratification percentages, not percentages of votes cast. Eligible stake, or an eligible seated committee member, that has not voted counts as No; abstentions are excluded. The ordinary non-zero-denominator samples therefore add up to 100. The client displays the API percentages; it never recomputes the denominator or falls back to cast-vote counts. Zero is a value, not missing data. [The ledger rules at the revision used by #320](https://github.com/IntersectMBO/cardano-ledger/blob/085b8cc6b17c808b241d00096dfa27c0fcd09f12/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Ratify.hs#L138-L282) distinguish three **stake-pool exceptions** to the non-voter-as-No default: (1) on non-hard-fork actions during bootstrap, a pool that did not vote abstains; (2) after bootstrap on non-hard-fork actions, a pool's reward-account delegation to Always Abstain supplies an abstention; (3) after bootstrap on a motion of no confidence, reward-account delegation to Always No Confidence supplies Yes. On a hard fork every non-voting pool counts No, overriding those defaults. Explicit pool votes take precedence. The API, not the card, applies these rules. Inactive/unregistered DRep stake and explicit or automatic abstentions are excluded; Always No Confidence counts Yes only on a motion of no confidence, No otherwise.
- **DReps and stake pools** use percentages with one decimal in the reader's locale. The Yes and No segments fill the track, with a **2 px gap only when both are above zero**. A zero segment is not drawn; a positive segment is at least 4 px wide. Allocate the remaining width between the two segments, clamping the tiny segment to that minimum; never add the gap outside the track. A 0%/100% row has one full-width segment and no gap. The threshold mark is centred at the threshold's share of the **whole track**, not of the post-gap width.
- **The committee** uses the seated counts supplied by [UI Build 8.21 (#438)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/438), not the raw cast counts `yes`, `no` and `abstain`: "5 of 7 members Yes · 2 No · threshold 66.67%". Seated No includes eligible members who did not vote. If one seated member abstained, it reads **"5 of 7 members Yes · 1 No · 1 abstained · threshold 66.67%"**; omit the abstained part only when its count is zero. The bar in that example is 83.33% Yes and 16.67% No before display rounding: abstentions are excluded from its denominator. Expired, resigned and unregistered members do not count in that eligible seated basis. Until the seated counts are available, show "Tally unavailable" with the threshold part, no cast counts and no bar, even if raw cast counts exist.
- **Label (not a heading):** "Tally so far" for `tallyState: open`, "Final tally" for `final`, and **"Tally"** for `unknown`. It names the group of rows; page markup stops at `h3` (spec 03, section 2.2.1).
- **Percentages unavailable:** when either `yesPercentage` or `noPercentage` is `null`, the row reads **"Tally unavailable · threshold 67%"** and has no bar, threshold mark or vote counts. If the threshold is also missing: **"Tally unavailable · threshold unavailable"**. Check for null, not falsiness. An info action retains its "no threshold for info actions" suffix. No live percentages are invented while the evaluation-epoch data sources for [committee state (#440)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/440), [DRep stake (#441)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/441) and [pool stake (#442)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/442) remain pending.
- **Info actions** cannot be ratified (CIP-1694 sets their thresholds to 100%), so an available row reads **"31.6% Yes · 68.4% No · no threshold for info actions"** and carries no threshold mark. Its Yes/No bar is still drawn.
- **Security group.** CIP-1694 lists ten security-relevant parameters: `maxBlockBodySize`, `maxTxSize`, `maxBlockHeaderSize`, `maxValueSize`, `maxBlockExecutionUnits`, `txFeePerByte`, `txFeeFixed`, `utxoCostPerByte`, `govActionDeposit`, `minFeeRefScriptCostPerByte`. A parameter change touching any of them shows the stake pool row as well. The client must not guess this from the title; the API says so.
- **Bootstrap phase.** CIP-1694 allowed only parameter changes (committee alone), hard forks (committee and stake pools) and info actions before DRep voting began. For an action decided in that phase the committee and stake pool rows are shown and the DRep row reads "Not counted: this action was decided in the bootstrap phase, before DRep votes counted." No DRep bar is drawn.
- **Thresholds are data, with up to two decimals and trailing zeros dropped:** 67%, 51%, 66.67% (localized in the reader's locale). Never round 66.67% to 67%: that can make a passing action appear to fail. The numbers on the boards are samples. The real ones are protocol parameters, and the committee's is set by the constitution and committee state at the time. A threshold the API cannot supply is shown as "threshold unavailable", not as zero and not as a guess: "22.3% Yes · 77.7% No · threshold unavailable". The bar remains when percentages exist, but there is no threshold mark. A threshold of zero is known, not unavailable.

Ledger semantics were checked against the pinned Ratify.hs on 29 November 2026; the API computes the denominators and the card shows the resulting percentages as given. Assumptions still needing a governance-literate check before the build: that the bootstrap rule is applied by the ledger era or protocol version in which the action was ratified or expired, not by the date it is viewed; and that "committee update in a state of no confidence" (a different threshold, the same voters) needs no separate row in the table above.

**Zero denominator in a design sample.** A `0.0% Yes · 0.0% No` pair does not mean that all eligible stake or members voted No. For the retained samples with no known denominator, use `Tally unavailable` with the available threshold, and draw no bar, threshold mark or vote counts. A known denominator with zero Yes remains `0.0% Yes · 100.0% No`. All seated members abstaining also leaves no denominator for the percentage; use the unavailable row. This is a conservative design-sample decision for #439, not a change to ledger evaluation or the API.

### 7.3 Compact card (Timeline)

The labels, the title in at most two lines (three below 768 px), the ID, the first two lines of the rationale in quotation marks if there is one, "View on GovTool ↗" and "Rationale and tally", which opens the Votes tab at that action. No tally on the timeline. This card has room for one link out, which follows rule 10 of section 8.

### 7.4 When the reference is incomplete

| Case | What the card shows |
| --- | --- |
| Metadata could not be read | "Title unavailable" in place of the title, one sentence saying the ID, type and vote still come from the chain, and the ID. Tallies and links stay |
| The vote refers to an action the source does not have | "Governance action not found", one sentence, and "View the vote transaction ↗" in place of the GovTool link |
| Type or status unknown | "Type unknown" and "Status unknown" labels, never a blank |
| Rationale file could not be loaded | "The rationale file could not be loaded.", Try again, "Open the rationale file ↗". The vote and tallies stay |
| No rationale | "No rationale published." |
| Date of the vote unknown | "Date unknown" in the date position, in the warning colour with the words |

A page with any of these also shows one warning alert at the top saying what is missing and that the votes themselves are complete.

## 8. External handoffs

1694.io shows what a DRep did. Reading the full action, voting, registering and discussing happen on GovTool.

| Link | On the mainnet site | On the preview site | Where it appears |
| --- | --- | --- | --- |
| View on GovTool ↗ | `gov.tools/governance_actions/{id}#{index}` | `preview.gov.tools/governance_actions/{id}#{index}` | Timeline, Votes, Impact |
| Vote on GovTool ↗ / Open GovTool ↗ | the same action, or GovTool's home | the same on `preview.gov.tools` | Votes, for the owner |
| Proposal discussion ↗ | `gov.tools/proposal_discussion` | `preview.gov.tools/proposal_discussion` | Budget proposals (#245) |
| Register on GovTool ↗ | `gov.tools/register_drep` | `preview.gov.tools/register_drep` | Home, About DReps |
| AdaStat ↗ | `adastat.net/governances/{id}` | `preview.adastat.net/governances/{id}` | Votes, Impact |
| The governance action on 1694.io, labelled **View the action** (decided 20 November 2026; label and page designed in [spec 14](14-governance-actions.md), [#361](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/361)) | `/cardano-governance-actions/<governance action id>`, inside the site: same tab, no ↗ | The same path on the preview site | Wherever a governance action is linked, once that page exists (rule 10) |
| View transaction ↗ | `cardanoscan.io/transaction/{hash}` by default | `preview.cardanoscan.io/transaction/{hash}` by default | Timeline, Delegators, Voter, transaction dialogs |

Rules:

1. An external link names its destination and ends with ↗. Colour alone never marks it.
2. It opens in a new tab with `rel="noopener noreferrer"`. 1694.io stays where it was, so closing the tab is the way back.
3. The destination follows the network of the site: mainnet to `gov.tools`, preview to `preview.gov.tools`. A preview page never links to mainnet, and the other way round. **Exception for editorial Learn content (decided by Darlington, 30 November 2026, on [UI Build 8.19](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/337)):** content that cites mainnet history, such as the sources under Ongoing workstreams on the CIP-1694 Learn page, keeps its mainnet links, because those actions do not exist on Preview. On the preview site each such link says it goes to mainnet, in its visible text and its accessible name ([UI Build 8.48](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/468)). The cross-network crawl of #337 allow-lists that content by route and fails on any other cross-network link.
4. On the preview site the source badge reads "preview testnet" and the Preview label sits beside it.
5. There is no confirmation step before leaving: nothing is signed or sent by following a link.
6. **AdaStat stays** as the second link on a governance action until the 1694.io governance action page exists; from then on rule 10 decides. Darlington's first answer was "Yes, keep adalink", which this document read as "keep AdaStat"; AdaLink is a different project. **Confirmed by Darlington, 21 November 2026**: "AdaStat, adalink was a typo". AdaStat is also the third block explorer (rule 7; spec 04, section 15.5).
7. **Transactions open in Cardanoscan by default** (decided: "go with the ticket"; the #238 build tickets already say so). "View transaction", address and DRep explorer links all follow the reader's block explorer preference: Cardanoscan, Cexplorer or AdaStat (spec 04, section 15). One function builds every such URL from the link kind, the identifier, the site's network and the preference. No component concatenates an explorer URL itself. The handoff sheet and the page 15 voter boards read Cexplorer until revision 722 and now read Cardanoscan.
8. The link text does not name the explorer ("View transaction ↗"), so it stays true whatever the preference. Its accessible name does: "View transaction on Cardanoscan, opens in a new tab".
9. The GovTool and AdaStat hosts come from configuration (`NEXT_PUBLIC_BASE_URL_GOVTOOL`, `NEXT_PUBLIC_BASE_URL_ADASTAT` today). The explorer hosts and path patterns for both networks become configuration too.
10. **Governance action links follow the reader's Governance action view preference** (decided by Darlington, 19 and 20 November 2026; spec 04, section 15.10; build tickets [#324](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/324) and [#327](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/327)). The choices are 1694.io (default), GovTool and AdaStat. With 1694.io chosen, only the 1694.io link is shown. With GovTool or AdaStat chosen, the 1694.io link comes first, then the chosen one; the external view that was not chosen is not shown. A place with room for one link (the compact card, section 7.3) follows the reader's selection: the 1694.io link by default, otherwise the chosen external link. One function returns the links in order, and no component decides which to show.
11. **On the governance action page itself the 1694.io link is left out** (decided 19 November 2026).
12. **Until the 1694.io governance action page exists**, links keep GovTool then AdaStat as in the table above, for every value of the preference, and a one-link place keeps GovTool. The preference is shown and saved meanwhile (decided 20 November 2026).
13. **Things only GovTool can do** (voting, registering as a DRep, GovTool's home, proposal discussion) are not governed by the preference. They link to GovTool as a branded, prominent call to action where feasible (decided 19 November 2026: "These should usually be branded and prominent CTA when feasible"). Its look is drawn since Penpot revision 1693 on the budget boards, for a mandate action in voting ([spec 09](09-budget-proposals.md), section 8.3); no board of page 16 carries it, and the call to action on the governance action page is drawn in [spec 14](14-governance-actions.md), section 5.2 (#361).

## 9. Rationale: adding one, and turning a note into one

Decided on 19 November 2026: "Keep rationale on 1694.io. Lets also allow them to turn a note into a rationale." Boards `Rationale: …` on page 16; flows "Add a rationale to a vote" and "Turn a note into a rationale" in View mode.

A **note** is stored by 1694.io, can be shared with everyone, with delegators only, or kept for its author alone, and can be edited or deleted. A **rationale** is a metadata file referenced by the vote's on-chain anchor: public, readable by anyone, and not withdrawable. Publishing one sends the vote again with the same choice and the anchor attached, in a new transaction with a network fee (this is what the existing code does). The design never lets that difference pass unremarked.

| Step | Board | What is drawn |
| --- | --- | --- |
| Entry from a vote | `Votes: owner` | **Add rationale** on a vote of the owner's that has none, while the action is open |
| Entry from a note | `Timeline: owner` | **Use as vote rationale** on a note entry, beside "Read note" |
| Choose a source | `Rationale: choose a source` | The vote it belongs to; two row buttons: "Write a new rationale", "Use one of your notes"; Cancel |
| Write | `Rationale: write` | The vote; a text area; "Plain text or Markdown. It is shown in the language you write it in."; Review, Back |
| Choose a note | `Rationale: choose a note` | The vote; **all** the owner's notes, newest first, as radio rows with date and visibility ("Shared with everyone", "Shared with delegators only", "Only you can see it"); that the list includes notes only the owner can see; that the text is copied and the note stays as it is; Continue, Back |
| Choose a vote | `Rationale: choose a vote` | Reached from a note. The note's title; the owner's votes on open actions that have no rationale, as radio rows; Continue, Cancel |
| Review | `Rationale: review` | "Transaction · network fee" and the network label; the vote; the text with "from your note …" and Edit text; a warning: **"A rationale is public and cannot be withdrawn"**, with what happens to the note; that publishing sends the vote again in a new transaction; Publish with my vote, Back |
| Review, note not public | `Rationale: review, note not public` | The warning becomes "This note is for delegators only. As a rationale, its text becomes public"; a checkbox "I understand that this text will be public."; Publish stays disabled until it is ticked |
| Review, note only you | `Rationale: review, note only you` | The same acknowledgement pattern. The warning reads "Only you can see this note. As a rationale, its text becomes public", with: "A rationale is published as a metadata file and anchored on chain with your vote. Anyone can read it, and it cannot be withdrawn. The note itself stays private: only you can see it."; the checkbox "I understand that this text will be public."; Publish stays disabled until it is ticked. Added at revision 849 (decided 19 November 2026; section 15) |
| Published | `Rationale: published` | Success: "Anchored on Mainnet with your Yes vote"; the transaction and "View transaction ↗"; that the note has not changed; View the vote, Close |

Rules:

- The text is **copied** from the note. Afterwards the two are independent: editing or deleting the note does not change the rationale, and the review step says so.
- When a note is used as a vote rationale, only the note's text is copied, as its Markdown source. Attachments are not copied, and an image uploaded to the note is left out of the copied text. The owner can still change the text at Review with Edit text. Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); recorded in [#335](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/335) (section 12, row 14).
- Between Review and Published the flow is: host the metadata file, sign, submit, confirm. Those states (preparing the file, waiting for the wallet, declined, submitted, not confirmed in time, failed, signing offline for a login-file session) are the transaction states of spec 04 section 9 and the hosting states of spec 06 sections 6.2 and 8. They are reused, not redrawn here. Declining in the wallet returns to Review with the text intact.
- If the action closes between opening the dialog and publishing, Review says the vote can no longer be re-sent and offers nothing to sign.
- "Choose a vote" with nothing to choose says why (no open vote without a rationale) and offers Close. This state is specified here and not drawn.
- A rationale that already exists is shown, not edited in place. Replacing a published rationale is another re-sent vote; whether to offer it is listed as an open point (section 14).
- Only the profile's owner, as established by spec 04's ownership states, sees either entry point. Ownership is checked again when the dialog opens and before signing.

**Dependency on #242.** The entry point on a note, the list of the owner's notes, their titles, dates and visibility, and the route "under Notes" all rely on the note model that #242 specifies. This ticket draws only the note entry on the timeline and the three dialogs that read a note. Build tickets for the note-to-rationale path are blocked by #242's note API and list; "Write a new rationale" is not. The note model is now specified in [spec 08](08-notes-and-publishing.md); section 15 below records what it settles here.

## 10. State matrix

Required behavioural coverage. A row is drawn on page 16 unless it says otherwise.

| Surface | States | Key assertion |
| --- | --- | --- |
| Timeline | Default; owner; votes only (filtered); nothing matches; no activity; loading; loading older activity; start of the record; could not load; stale data; details missing; long content | Empty, filtered-to-nothing and failed are three different messages. The profile frame stays usable when the timeline fails |
| Votes | Default; rationale open; nothing matches; no votes; loading; could not load; stale data; reference missing; long content; owner; preview network | A not-voted row is never shown as an abstention. A failed rationale fetch does not hide the vote |
| Impact | Default; your own page; automatic option; no votes counted; never delegated; loading; could not load; stale data; reference missing; and, from section 21: totals unavailable; no delegation on record; period unconfirmed; DRep not in this record; page past end; always no confidence | Never delegated and nothing counted yet are different |
| Reference card | Full; compact; title unavailable; action not found; not voted; bootstrap-phase action; every label | Section 7.4. Tallies only for the groups that vote |
| Tally row | Open; final; unknown state (label "Tally"); muted not-voted; info action without threshold mark; DRep votes not counted (bootstrap); threshold unavailable; percentages unavailable with known or missing threshold, including a zero denominator or all members abstaining; seated committee with and without abstention; zero Yes; all Yes | Section 7.2 and section 18. No row for a body that does not vote; no bar or counts when unavailable; no mark when the threshold is unavailable or inapplicable; no zero-width segment |
| Rationale | Choose a source; write; choose a note; choose a vote; review; review with a note that is not public; review with a note only its author can see; published. Nothing to choose, action closed meanwhile, and the transaction states: specified, not drawn here | Public and permanent is stated before anything is signed |
| External link | Mainnet; preview; explorer preference applied | A preview page never links to mainnet |

Freshness follows spec 05 section 7.1: data is called stale when the last successful update is more than 24 hours old or two or more epochs behind. Stale pages keep their content and say when the record was last updated, with "Check again".

## 11. Responsive, accessibility and localisation

Use spec 03's roles and components. Light and dark. Reference widths 1280, 768 and 375 px with no page-level horizontal scroll.

- From 1024 px the list and the side cards sit side by side; below, the summary card moves above the list and the source card below it. From 768 px the timeline has a date column and rail; below, dates sit above entries.
- Filters: chips wrap; selects sit in a row from 768 px and stack below. The pager shows page numbers from 768 px and Previous, "Page 1 of 10", Next below.
- Tally rows put the group name beside the sentence from 768 px and above it below. The bar never exceeds the card.
- Long titles wrap; the compact card truncates after two or three lines with the full title available to assistive technology. IDs are shortened in display and copied whole. Rationale text is the author's: it is not translated and wraps without breaking the page.
- Chips are a group of toggle buttons with `aria-pressed`; selects are labelled; the pager is a `nav` with the current page marked. Tabs are links with `aria-current`.
- A tally row has a text alternative carrying the body, its available percentages or seated counts (including abstentions), and the threshold or its unavailability; the bar is decorative beside it. The threshold mark is not the only way the threshold is given.
- Vote, status and type are words with marks. "Did not vote" differs by outline and hollow mark, not only by grey. The muted treatment keeps text at 4.5:1 or better against its surface (checked on the boards for both themes).
- Loading older activity announces how many events were added and leaves focus where it was. Filter changes announce the new count. Copy announces "Copied".
- The rationale dialogs follow spec 04 section 3: focus moves into the dialog, stays there, and returns to the control that opened it. Radio rows are a radio group. The disabled Publish button says what is needed.
- Dates and numbers use the active locale and the reader's preferences for date style, time zone and ada amounts (spec 04, section 15). Epoch numbers are always shown beside dates. CJK text carrying Latin words needs room for one more line than a character count predicts.
- Six UI languages are drawn for the three default screens. The new tally labels and the Overview tab are translated on those boards; the rationale dialogs, the handoff sheet and every error state are English only. All translations are unreviewed drafts.
- Keyboard order, focus, announcements and zoom are requirements here and cannot be executed in a design file.

### 11.1 At 1536 px

Decided by Darlington on 19 November 2026: the large-desktop tier of 1536 px applies to every page (spec 03, section 2.4). Checks for these boards are in spec 03, section 11.1 (revision 880).

On all three screens the main column is 1092 px and the side column stays 300 px with a 48 px gap, the same split as the Notes tab (spec 08, section 5.4), so the side cards do not move when a reader changes tab. A card 1092 px wide whose text stops at 640 or 720 px would be half empty, so **the width is used inside the card**.

| Screen | What the width is for | Rule at 1536 px | Board |
| --- | --- | --- | --- |
| Votes | **The tally beside the action** | A full card (section 7.1) has two columns. Left, 556 px: the badges, the title, the action ID with copy, the rationale box or "No rationale published", and the links. Right, 440 px, level with the title: the tally, one row per voting body, sentence first and bar second (section 7.2). The date and epoch stay at the top right corner. A card with no tally (reference missing, action not found) keeps one column. Five a page, unchanged; the list is about a fifth shorter | [`Votes — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=687a443e-fd0a-568a-8c3d-d0cff258d1f5) |
| Impact | The same card | As Votes, with the DRep who voted and "While delegated to …" in the left column | [`Impact — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=2c21b553-906b-5302-b8af-d0a8ef958148) |
| Timeline | **The DRep's words beside the action** | A compact card (section 7.3) has two equal columns when it has words to show. Vote: badges across the top, then title, action ID and links on the left, and the rationale excerpt on the right, up to four lines instead of two. Note: title and Read note on the left, the excerpt on the right, up to four lines instead of two. A vote with no rationale, and the delegation and profile rows, keep one column. The date column, the rail and the epoch headings are unchanged | [`Timeline — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=8430f50c-1292-580d-81e2-ccee8be1edf9), [`Timeline — 1536 — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=2b484253-c636-5ab1-aa48-4278d916bfd4) |
| Side column | Nothing new | Reading this timeline; Voting record and Where this comes from; By DRep and Where this comes from: as at 1280 px, 300 px wide | the same boards |
| Rationale dialogs | Nothing | 560 px, centred (spec 04, section 3.1) | [`Rationale: choose a source — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=8c4d9e13-545f-5fb2-8cf0-0605aaed97fc) |
| Governance reference and handoff | Not drawn | A specification sheet, not a screen. The two-column forms of the cards are on the boards above | |

Rules:

1. Source order inside a card is unchanged: status, title, ID, voter, tally, rationale, links. The tally column is placed with CSS and is read after the title and ID. On the timeline the excerpt keeps its place after the ID.
2. The split depends on the card's own width, not the viewport: below about 1000 px of card (full) or 800 px (compact) the card is one column. A container query or the 1536 px breakpoint both give the drawn result.
3. The rationale box, when opened to its full text, stays in the left column and grows downward; the tally stays where it is.
4. Long titles wrap inside the left column; nothing is cut that 1280 px shows.

States, written and not drawn at 1536 px: owner (the band above the list at most 760 px; Add rationale and "Use as vote rationale" in the left column), rationale open, votes only, nothing matches, no activity or no votes, loading (placeholder cards of one column), loading older activity, start of the record, could not load, stale data, details or reference missing (the alert at most 760 px), long content, preview network, your own page, automatic option, never delegated. Panels stay at most 720 px wide.

## 12. Decisions and the data they need

Darlington's answers of 19 November 2026 to the questions in the #241 report, and one of 21 November 2026 (row 9):

| # | Question | Answer | Applied as |
| --- | --- | --- | --- |
| 1 | Notes on the timeline | Keep them as drawn | No change |
| 2 | Actions the DRep did not vote on | "List them and maybe greyscale treatment of the voted on ones" | Listed; not-voted rows muted, voted rows full strength. **Decided, 21 November 2026.** Asked whether to mute the not-voted rows, as drawn: "I was suggesting greyscale as a way to achieve a muted state, but you can make a recommendation." Recorded as the assistant's recommendation under that go-ahead, not his wording: the not-voted rows are the muted ones, with `text.secondary` and `border.subtle` on `surface.sunken` and no greyscale filter, and text still at 4.5:1 or better (section 5.1) |
| 3 | Votes per page | Five | No change to the boards; the code's 10 becomes 5 |
| 4 | Where rationale lives | "Keep rationale on 1694.io. Lets also allow them to turn a note into a rationale" | Section 9 |
| 5 | Second external link | "Yes, keep adalink"; then, on 21 November 2026, "AdaStat, adalink was a typo" | **Decided: AdaStat.** It is the second link on a governance action and the third block explorer (section 8, rule 6; spec 04, section 15.5) |
| 6 | Explorer for transactions | "go with the ticket" | Cardanoscan by default; a preference decides (section 8) |
| 7 | Tally scope | "add tally for other voting groups but only if they allowed to vote on the specific action type" | Section 7.2 |
| 8 | Voter tab label | "go with the most useful one and update the spec" | Overview · Impact; page 15 boards and spec 06 agree |
| 9 | How a governance action, and a treasury withdrawal's amount, is attributed to a voter's DRep (21 November 2026, on [review note 51950 of !539](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/539#note_51950)) | "Lets go with your recommendation to count each governance action once", and "For the voter's “Treasury withdrawals that passed” card and the votes-by-type card: Option 1, At ratification" | Each action once, under the DRep delegated to at the epoch boundary where it was ratified (section 16.4, item 2; API items 16 and 17). **Added 21 November 2026, both decided.** For Votes by type of action, asked whether an expired or dropped action counts under the DRep delegated to when it expired or was dropped, an open action under today's delegation, and an automatic option is not counted: "Yes" (section 16.4, item 2). Asked whether the treasury info bubble's first sentence ends "…each counted once under the DRep this address was delegated to when it was ratified.": "Okay, this is fine" (section 16.4, item 3). Two checks are still open, neither of them his, and both now also cover the boundary where an action expired or was dropped (section 16.4, item 6) |

**Decided by Q under Darlington's delegation, 21 November 2026.** He wrote: "Please make all decisions going forward and close all loops on your own". Rows 10 to 14 are Q's decisions under that delegation, not his words.

| # | Point | Decided | Applied as |
| --- | --- | --- | --- |
| 10 | Whether the Votes tab's summary takes the profile's since-registration window | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): yes. The summary sentence ("41 votes on 46 governance actions") and its counts use that window and count closed actions only, so they equal the profile's participation figures; the list still lists open actions the DRep can vote on, which are not in the count. Follows his "scoped numbers to their since registration" | Section 5; spec 06, section 15.7.1, item 5 |
| 11 | An automatic option at the ratification boundary, on the treasury card | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): the reading of section 16.4, item 2 is accepted; such a withdrawal is in none of the card's parts | Section 16.4, item 2; section 16.3 |
| 12 | The four figures of Activity in numbers and their charts | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): they stand as drawn | Section 16.1, item 8 |
| 13 | Where a not-voted row sits in the Votes list | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): a not-voted row is placed by the governance action's submission time; a voted row keeps its vote time; one list, one order. Recorded in [#319](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/319) | Section 5.1 |
| 14 | What is copied when a note is used as a vote rationale | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): only the note's text, as Markdown source; attachments are not copied and uploaded images are left out; the owner can still edit the text at Review. Recorded in [#335](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/335) | Section 9, Rules |

**A further answer of 21 November 2026, decided.** Asked whether stake-change events are shown at 1% or more and ₳ 1,000 or more, Darlington answered: "Yes". A delegator's change of stake is a timeline entry only when it is at least 1% **and** at least ₳ 1,000 (section 16.2, item 4; API item 15 of section 16.3).

What the API must supply that the inspected frontend does not show it receiving. None of it is built by this ticket.

| # | Data | Needed for |
| --- | --- | --- |
| 1 | For a DRep: the governance actions it could have voted on and did not, with the rule applied (open while the DRep was registered; spec 06, section 15.7.1, item 6), pageable together with its votes and filterable by "Did not vote" | Section 5.1 |
| 2 | Per governance action: yes and no tallies and the threshold in force for DReps (stake), stake pools (stake) and the committee (members seated, yes, no), and which groups vote on it | Section 7.2 |
| 3 | Whether a parameter change touches a security-relevant parameter | The stake pool row |
| 4 | Whether an action was decided in the bootstrap phase | The DRep row |
| 5 | Totals for the voting record: Yes, No, Abstain, Did not vote, and the number of actions | Section 5 |
| 6 | Server-side filters for vote, action type and status, and five items a page | Section 5 |
| 7 | The owner's notes with title, date and visibility; the owner's votes on open actions without a rationale | Section 9, with #242 |
| 8 | The time of the last successful update and its epoch | The source line and the stale state |

## 13. Acceptance criteria for implementation

1. Timeline, Votes and Impact keep their routes. Tab, filters and page come from the URL only; nothing is restored from storage.
2. The Votes list shows five governance actions a page, including those not voted on. A not-voted row reads "Did not vote" in words, is distinguishable without colour, and is never counted as a vote or an abstention.
3. A card shows a tally row for exactly the groups in section 7.2's table for its type of action, each with its own threshold. Info actions show no threshold. A bootstrap-phase action shows the DRep row as not counted. No group is drawn at zero because it does not vote.
4. Every case in section 7.4 renders without hiding the vote.
5. Every external link names its destination, ends with ↗, opens a new tab and stays on the site's network. No preview page links to mainnet.
6. "View transaction", address and DRep explorer links are built in one place, default to Cardanoscan, and follow the stored preference on both networks.
7. Adding a rationale shows the vote, the text, that it is public and permanent, and that it is a transaction, before the wallet is asked to sign. From a note that is not public, Publish is disabled until the acknowledgement is ticked. Declining in the wallet keeps the text.
8. Turning a note into a rationale leaves the note unchanged, and the result says so.
9. Loading, empty, nothing-matches, failed and stale are distinct on all three screens, and a failure in one tab leaves the profile or voter frame usable.
10. The voter tabs read Overview and Impact in all six languages.
11. Desktop and mobile, light and dark, keyboard-only and screen-reader checks are run on the built pages. Design renders and a simulated prototype are not evidence of them.

## 14. Evidence and open limitations

### Penpot source

| What | Where |
| --- | --- |
| File | `1694.io 2.0`, `567e025f-9099-812e-8008-f346ae1e37b3`, read back at revision **768** on 19 November 2026 |
| Page `16 Activity and governance` | `f50c718d-933a-517e-8668-9d0c7e74a4a8`, 167 boards |
| Page `15 Profiles` | `db24d758-99a3-5fdc-b6ad-82a139451c84` (voter boards: tab label and explorer wording; links to other pages removed) |
| Page `13 Wallet and account` | `7c27a93d-babd-5bb7-9874-eae83a13726c` (account menu and preferences, spec 04) |
| Page `12 Prototype` | `6777a122-d2ec-582c-86e2-35ba65969e18`, the journey across screens |
| Board names | `<state> — <width> — <theme>`, with a language suffix on translated boards |

Boards changed or added for the 19 November answers:

| Board family (page 16) | Board id of the 1280 px light board | What changed |
| --- | --- | --- |
| `Votes` (and every Votes state) | `2ff14fc6-e30f-5a93-8f31-98faf880ba2f` | A not-voted row in the list; tally rows for each voting body; the count line counts actions; ten pages of five |
| `Votes: owner` | `37674da5-4867-5b89-a134-f4d408b28b86` | Add rationale opens the new dialogs |
| `Timeline: owner` | `4672b0dd-f191-50e4-b894-a7d80a6859c7` | "Use as vote rationale" on a note entry |
| `Impact` (and every Impact state) | `e8b7d3df-b0f1-5b8c-88cd-fd07b165a88b` | Tally rows for each voting body; tabs read Overview · Impact |
| `Governance reference and handoff` | `25c054ff-2f22-582d-a1dd-125810defe07` | Not-voted and bootstrap-phase cards; the table of who votes on what; the "Did not vote" label; Cardanoscan; the explorer rule |
| `Rationale: choose a source` | `7d82fd56-6f67-5ae9-ae46-c9da63d54903` | New |
| `Rationale: write` | `a3b27633-a6f8-5627-af3f-66b703f243d5` | New |
| `Rationale: choose a note` | `2940fab5-ccb9-56c9-9455-993a64f2d4d3` | New |
| `Rationale: choose a vote` | `41547bed-82d3-55d6-8f74-ed03d9ca0288` | New |
| `Rationale: review` | `87c0fc3e-0a58-5c44-86bb-7b97ac552320` | New |
| `Rationale: review, note not public` | `edbafd7c-7903-5eb4-84b6-1ba58b051c3c` | New |
| `Rationale: review, note only you` | `e8467a36-cf1b-522d-b296-2a7d6ec728e1` | New at revision 849 (section 15) |
| `Rationale: published` | `bf6ef13e-13f3-5f45-98cc-7e9e2530bf7d` | New |

Coverage on page 16: Timeline 12 states, Votes 11, Impact 9, each at 1280 px light, 375 px light and 1280 px dark, the main states also at 768 px light and 375 px dark; the three default screens in five more languages at 1280 and 375 px and one dark board each; the reference and handoff sheet at five sizes; the seven rationale dialogs at 1280 px light, 375 px light and 1280 px dark.

### Prototype

Penpot's viewer does not follow a link to a board on another page: it lands on the last board of the current page (clicked at revision 704; not clicked again at 722 before the links were removed). So every link on pages 13 to 16 stays on its own page, and the journey across screens is on page 12. At revision 722 page 15 still carried 106 links to page 12 boards, added for #240; pages 13 and 14 had none. At revision 768 those are gone: links from a profile's Notes tab were pointed at the Notes placeholder on page 15 where one exists at that size, and the rest (Delegate, the breadcrumb to the directory, the Timeline and Votes tabs, Switch account) were removed from page 15. Page 15 now has 318 links to its own boards and 40 Back links; page 13 has 111 links, page 14 has 26, page 16 has 382 links and 630 external links, and page 12 has 659 links, 153 external links and 39 Back links. No link on any page points at a board on another page.

### Checks

Checked on 19 November 2026. The boards were written as revision 765 and one board (the 768 px handoff sheet, whose table became cards) was corrected as revision 768. Opening the file in Penpot's editor to validate it moved the counter from 765 to 766 without changing a board.

| Check | Result |
| --- | --- |
| Write and read-back | The guarded writer changed only boards that differed (pages 00, 12, 13, 15, 16), cleared no page and found no hand edits. A fresh read of revision 768 matches the build on all 910 generated boards; no broken component, shape or link reference; 10,068 component copies; the library's 42 variant sets untouched |
| Structure | Penpot's own validation in the editor returns no errors at revision 768; the schema check returned the file. The offline structural audit reports 0 errors and 0 warnings over 117,134 objects |
| Containment, target size, overlap and contrast | Pass for the whole file on the build written as revision 768: 295,340 checks, none failed, of which 60,188 are contrast samples. The muted not-voted rows are included |
| Text fits its box | From the font files, whole file: 55,737 texts, none failed. In Penpot's own render: 64 boards, 4,372 text blocks, none taller or wider than its box |
| Rendered by Penpot | 64 boards at revision 765 to 768: the Votes default at all five sizes and in Japanese, Votes owner and reference missing, Timeline owner at 1280 and 375 px, Impact, the handoff sheet at all five sizes, all 21 rationale boards, the 16 preferences boards, the account menu at five sizes, the voter page at four, the Read me. The assistant looked closely at about fifteen of them (Votes light and dark, the handoff sheet at 768 px, Timeline owner at 375 px, two rationale boards, three preferences boards, the account menu at 375 px, the voter page); the rest were rendered and measured, not read |
| Prototype targets | All 1,496 links with a destination resolve to a board on their own page; 783 external links; 79 Back links |
| Clicked in Penpot's viewer | 22 attempted at revision 765, 21 landed where the file says: five on page 13 (including menu to Preferences, a choice to Saved, Reset), two on page 14, four on page 15 (including the two repointed Notes links), seven on page 16 (Add rationale through to Published; note to Choose a vote; one GovTool link), three on page 12. The 22nd, an AdaStat link, was not executed: the test browser timed out before the click. Not a finding about the link |
| Library | 46 colour styles, 51 text styles, 164 components in 42 variant sets, no broken reference |

Evidence is kept in the conversation's Files: generators `7d0590e7d87a47ebb33fcca68bb09123`, the build `83fc396f0170405a8edb62bad02b6e10`, the read-back of revision 768 `e91f26cb03a84c7bafabbb58481471cb`, renders and audit reports `c0fb2b922e37410ba5ac096449368863`.

### Not checked, and open

- No independent design review of this page or of the 19 November changes.
- Translations are unreviewed drafts. The rationale dialogs, the handoff sheet and the error states are English only.
- No board at 320 px; no zoom or reflow test. Keyboard order, focus and announcements are written requirements.
- The tally rules were read from the CIP text, not from the ledger or from live governance data. The assumptions in section 7.2 need a governance-literate check.
- The explorer path patterns for Cexplorer and AdaStat, and the preview hosts of all three explorers, were written from memory of those sites and not fetched (they refuse automated requests). Verify each before it ships.
- The votes API was not traced to the backend; section 12's data list is what the design needs, not a finding about what exists.
- Replacing or correcting a rationale that is already published is not designed.
- The transaction and hosting states between Review and Published are reused from specs 04 and 06 and were not redrawn with rationale wording.
- No answer awaits Darlington's confirmation: which rows are muted (section 5.1) and AdaStat (section 8) were both settled on 21 November 2026.

## 15. Amendments for Notes, 19 November 2026

Made with [spec 08](08-notes-and-publishing.md) for [#242](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/242). Sections 1 to 14 describe revision 768, apart from the three places in sections 9, 10 and 13 that now name the only-you review step. Darlington reviewed and merged spec 08 on 19 November 2026 and decided that an only-you note can be the source of a rationale; that changed page 16 at revision 849, as the last two rows say. Which of spec 08's points are his decisions and which are standing defaults is in its section 13.

| Topic | Sections 1 to 14 say | With spec 08 |
| --- | --- | --- |
| Which notes the timeline shows | "A note the reader may not see is not listed and not counted" (section 4), with the rule left to #242 | The matrix of spec 08, section 4. Signed out: notes shared with everyone only. Delegators-only notes for wallets that delegate to the DRep when the timeline is loaded. Only-you notes for the owner alone. Counts and the Notes chip use the same set |
| How the timeline learns who is reading | Not addressed | **Build requirement.** `GET /dreps/:voterId/activity` takes the reader's stake key from the query string today and uses it, unverified, to decide which restricted notes to return (spec 08, section 2.1, finding S1; read in the source at `5f7bbef8`, not reproduced). The reader must come from the authenticated session only. This applies to the timeline build ticket as much as to the notes ones |
| "Read note" on a note entry | The entry is drawn; its destination was #242's | Opens the note's page, `/dreps/[drepid]/notes/[noteid]` (spec 08, section 3). The page-16 boards keep their link to the page-16 placeholder state; the journey across screens is on page 12 |
| "Use as vote rationale" | One entry point: a note entry on the owner's timeline (section 9) | A second entry point: **Manage this note** on the note's page (spec 08, section 6.5). Both open `Rationale: choose a vote` |
| Kinds of note | "Shared with everyone or with delegators only" (section 9) | A third kind, **Only you**, is the owner's private draft (spec 08, sections 4 and 8). It is not on the timeline for anyone but the owner. **It can be the source of a rationale** (Darlington, 19 November 2026: "an only-you note can be a rationale"): Use as vote rationale is on the owner's only-you notes like any other, `Rationale: choose a note` lists them marked "Only you can see it", and the review step is `Rationale: review, note only you`, with the acknowledgement of `Rationale: review, note not public`. The note stays private; only the copied text becomes public and is anchored on chain. As first merged, this row said an only-you note was not offered |
| Page 16 boards at revision 849 | 21 rationale boards in seven states | 24 in eight: `Rationale: review, note only you` added at 1280 px light, 375 px light and 1280 px dark. `Rationale: choose a note` gained a fourth row, the only-you note, and its introduction says the list includes notes only the owner can see; `Rationale: choose a source` now counts "4 notes". Twelve other rationale boards moved down on the canvas with identical content. Page 16 has 170 boards. New links: the only-you row to the new review step, and from it Back, the acknowledgement, Edit text and close. Nothing else on page 16 changed |
| After a note has become a rationale | "Turning a note into a rationale leaves the note unchanged" | Also the other way round: editing or deleting the note later does not change the rationale, which is on chain. The delete dialog says so (spec 08, section 9) |
| Data for the rationale dialogs | Section 12, item 7: the owner's notes with title, date and visibility | Supplied by the note API of spec 08, section 14, item 11, to the owner's session only |

Not changed: a rationale goes on chain with the vote and a note does not. Nothing in spec 08 sends a note to the chain.



## 16. Amendments, 19 November 2026: the side column and delegation entries

Asked for by Darlington on 19 November 2026, after the same change to the Notes tab (spec 08, section 5.5). Drawn at Penpot revision **1240**. Nothing here is built.

### 16.1 The side column: Reading this timeline closed, kept in view, and Activity in numbers

Darlington: "lets give timeline the same treatment". Every `Timeline` board that shows the list carries the column. New states: [`Timeline: Reading this timeline open — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=a701a3c6-2089-5a73-af28-db43c7431e77) (also 375 px light and 1280 px dark) and [`Timeline: scrolled, side column in view — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=1f3757c5-31ad-5c59-ae40-2d1e5de81b6c) (also 1536 px light).

1. **Reading this timeline is closed by default.** A heading row with a chevron; the whole row is one button at least 44 px high with `aria-expanded`; Enter and Space work on it. Opened, it shows its three entries and pushes Activity in numbers down. It is closed on every visit and the choice is not stored.
2. **The column stays in view** from 1024 px: 24 px below the top of the window while the list scrolls, inside the list's area, never over the footer. The column is about 760 px tall closed. In a window shorter than the column it scrolls with the page until its last line is 24 px above the bottom of the window and holds there; scrolling up brings its top back. No scrollbar of its own. Below 1024 px it follows the list and is not held. The list comes first in the document at every width.
3. **Activity in numbers**, one card, four figures:

| Figure | Number | Chart |
| --- | --- | --- |
| Votes cast | All votes in the record | Three bars: Yes, No, Abstain, each with its label and number. The colours are those of the vote badges; the label carries the meaning |
| Votes by epoch | None | Six columns, one for each of the last six epochs, the current one last, each with its number above and its epoch under it; an epoch with none keeps its place with 0 |
| Votes with a rationale | "33 of 41" | One bar |
| Delegation changes | None | Last six epochs: two bars, Joined and Left, counted in stake addresses, each with its number; under them "Net voting power" with its sign |

4. Every figure comes from the chain record and none depends on who is reading. The card says "From this DRep's on-chain record. Notes are not counted.", so no note, restricted or not, enters a figure.
5. The figures are for the whole record or the stated six epochs. They do not follow the Show chips or how much of the timeline is loaded.
6. Nothing is read from a chart alone: every bar and column has its number as text. The bars are decoration for assistive technology. No tooltip, no animation, nothing to click.
7. Loading, could not load, no activity and nothing matches show no side column, as before. Stale data: the figures are as old as the record and the stale banner covers them. If the list loads and the figures do not, the card says "The figures could not be loaded." (specified, not drawn).
8. Which four figures and which chart for each were this document's proposal. They stand as drawn: decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own") (section 12, row 12), on the same footing as the Notes tab's side-column figures, which he confirmed as drawn for now ([spec 08](08-notes-and-publishing.md), section 13.4, item 40).

At 1536 px the column keeps its 300 px (section 11.1).

### 16.2 Delegation entries

Darlington: "The expanded delegation should show: when stake was increased or decrease; Joining (new delegation) and where they came from; Leaving and the drep they are switching to (name if we know it, or abbreaviated id)". Boards [`Timeline: delegation changes open — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=6a8c0181-a704-504f-879b-7d8bbef70114) (also 375 px light and 1280 px dark), and the single entries on every `Timeline` board.

| Entry | Title, or label in an opened bundle | Amount | Third line |
| --- | --- | --- | --- |
| A wallet starts delegating to this DRep | "New delegator" / "Joined" | Its stake, with + | "Came from *name*" when it delegated to another DRep before; the DRep's name when the site knows it, otherwise the abbreviated DRep ID; "Came from Always abstain" or "Always no confidence" for an automatic option; "First delegation" when it delegated to nobody before |
| A wallet stops delegating to this DRep | "Delegator left" / "Left" | Its stake, with − | "Moved to *name*", by the same rule; "Stopped delegating" when it now delegates to nobody |
| A delegator's stake grew | "Delegated stake increased" / "Stake increased" | The change, with + | "Now ₳ …", the stake after the change |
| A delegator's stake shrank | "Delegated stake decreased" / "Stake decreased" | The change, with − | "Now ₳ …" |

1. A DRep named in the third line is a link to that DRep's profile. The stake address is a link to the voter page in an opened bundle; a single entry keeps its "Voter page" link.
2. **The bundle.** Its summary gains the count of stake changes: "9 joined · 3 left · net +₳ 1,214,880.42 · 2 changed stake". "Show all 14" opens the rows in place, largest amount first, ten at a time, with "Show 4 more" and "Show fewer". Each row: an arrow and its label, the stake address, the signed amount, and the third line. The arrow repeats what the label and the sign say. Opening moves no focus; the rows are a list. The disclosure button has `aria-expanded` and `aria-controls` referencing the list. If "Show fewer" removes the focused control or row, return focus to the surviving disclosure button.
3. Stake changes are filtered by the Delegations chip and counted in the bundle, but **not** in "Delegation changes" of section 16.1, which counts joining and leaving.
4. **Decided by Darlington, 21 November 2026: when a stake change is worth an entry** (asked: shown at 1% or more and ₳ 1,000 or more? "Yes"). A delegator's stake moves a little every epoch with rewards. A stake change is an entry only when the stake at the epoch boundary differs from the previous epoch's by at least 1% **and** by at least ₳ 1,000; both conditions must hold. The amount is the difference between the two epochs, and the entry is dated at the boundary. This floor is for stake changes of a wallet that stays delegated. It is a different rule from the ₳ 500 floor under which a delegation is left out of Recent activity on the home page ([spec 03, section 5.3](03-design-system-and-shell.md#53-decisions-by-darlington-21-november-2026)): this section sets no floor for joining and leaving entries.
5. Not known: when the previous or next DRep cannot be determined, the third line is left out rather than guessed.

### 16.3 What these need from the API, and acceptance

| # | Needed | For |
| --- | --- | --- |
| 13 | Figures for one DRep from the chain record: votes by choice; votes in each of the last six epochs; the number of votes with a rationale; stake addresses that joined and left in the last six epochs and the net voting power | 16.1 |
| 14 | On each delegation event: for a joining wallet the DRep or automatic option it delegated to before, or that there was none; for a leaving wallet the one it delegates to now, or that there is none; each with the DRep's ID and its name when known | 16.2 |
| 15 | Stake-change events per delegator and epoch above the threshold of 16.2, item 4, with the change and the stake after it; counted in the bundle summary | 16.2 |
| 16 | For a voter and an optional DRep filter: for each type of governance action each action counted once under the DRep that 16.4, item 2 names: for a ratified action, the DRep the address was delegated to at the epoch boundary where it was ratified; for an action that expired or was dropped, the DRep delegated to at the boundary where it expired or was dropped; for an action still open, the DRep delegated to today. An address on an automatic option at that point counts as not delegated and the action is not counted. Returned: the number of actions by that DRep's last vote in force then (now, for an open action): Yes, No, Abstain, and of actions it had no vote in force on | 16.4 |
| 17 | For a voter (each enacted withdrawal once, in full, under the DRep delegated to at the epoch boundary where it was ratified, by that DRep's last vote in force then; 16.4, item 2) and for a DRep: the sum and the count of enacted treasury withdrawals by that vote: Yes, No, abstained or not voted | 16.4; spec 06, section 15.4 |

Acceptance, added to section 13:

- Reading this timeline is closed on arrival and opens and closes from the keyboard with its state announced. From 1024 px the side column stays in view while the list scrolls, never covers the footer, and can be reached in full in a window shorter than itself.
- Activity in numbers shows four figures that agree with the record (votes by choice add up to Votes cast; the figure for the current epoch equals all recorded votes in that epoch, not just the currently loaded or filtered rows), are the same for every reader, and each have their number as text.
- A joining entry names where the wallet came from or says "First delegation"; a leaving entry names where it went or says "Stopped delegating"; a known DRep ID is linked, using its name when available and otherwise its abbreviated ID. If the previous or next delegation is unknown, omit the third line; do not label missing history as "First delegation" or "Stopped delegating". A stake change shows the signed change and the stake now.
- "Show all n" opens the rows in place ten at a time and "Show fewer" closes them.
- Votes by type of action has a row for each of the seven types whose four numbers add up to its total, follows the DRep filter, and counts each governance action once by the rule of 16.4, item 2, the actions that were never ratified included: a ratified action under the DRep delegated to at the boundary where it was ratified, an expired or dropped action under the DRep delegated to at the boundary where it expired or was dropped, an open action under the DRep delegated to today, and no action for an address that was on an automatic option at that point; it is not required to agree with the list. The treasury card counts only enacted withdrawals, each once and in full, under the DRep delegated to at the epoch boundary where it was ratified; a withdrawal ratified while the address was not delegated, or was on an automatic option, is in none of its parts; its three amounts add up to Total passed; a withdrawal that expired or is still open is in none of them; the info bubble opens and closes from the keyboard.

Checks for these boards are in spec 06, section 15.6. Not checked: no independent design review; Darlington has not seen the boards; the figures-could-not-load case and the short-window behaviour are written, not drawn; the new strings are unreviewed drafts in the five other languages, and the labels of the opened bundle are English only.

### 16.4 Voter Impact: votes by type of action, and treasury withdrawals that passed

Darlington: "add charts for each gov action type with their collective drep votes (yes, no, abstain, no vote). Then lets total treasury budget approved (this is the sum of all proposals they voted yes on that pass), not approved (sum of all proposals they voted no on that passed). I would like to see what a pie chart looks like but if that doesn't make sense or not clear you can select a different chart". Boards [`Impact — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=e8b7d3df-b0f1-5b8c-88cd-fd07b165a88b) and [`Impact: explanation open — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=bdec75ef-f7bc-55fb-954f-8111803b5b3d) (also 375 px light and 1280 px dark).

**Votes by type of action**, a card above the list, under the DRep filter. One row for each of the seven types of governance action: the type, a bar in four parts (Yes, No, Abstain, No vote), the four numbers each with its key, and the number of actions of that type. "No vote" is an action that was open while the address delegated to a DRep who did not vote on it. A type with no action in the period keeps its row with zeros. Below 768 px the bar and the numbers go under the type. The rows follow the DRep filter. Each governance action is counted once, by the rule of item 2. The numbers on the board add up to the count above the list (37 votes, and 5 actions not voted on); that is the sample, not a rule (item 2).

**Treasury withdrawals that passed**, a card in the side column under By DRep (after the first card below 1024 px). It is the card of spec 06, section 15.4, counted for the address: each enacted withdrawal is counted once, under the DRep the address was delegated to **at the epoch boundary where the withdrawal was ratified**, and goes to the part named by that DRep's vote then (item 2).

| Part | On the board |
| --- | --- |
| DReps voted Yes | ₳ 148.20M, "6 withdrawals · 83%" |
| DReps voted No | ₳ 21.85M, "2 withdrawals · 12%" |
| Abstained or no vote | ₳ 9.40M, "1 withdrawal · 5%" |
| Total passed | ₳ 179.45M |

1. **The pie was drawn as a ring** and is kept: three shares of one total read clearly, and every amount is text beside it. The seven types of action are bars and not seven pies, because comparing seven pies of four slices is harder than comparing seven bars on one scale.
2. **The counting rule** (decided by Darlington on 21 November 2026: "Lets go with your recommendation to count each governance action once", and "For the voter's “Treasury withdrawals that passed” card and the votes-by-type card: Option 1, At ratification"; section 12, row 9). Only enacted withdrawals count. The counting unit is the governance action: each enacted withdrawal is counted once, in full, however many recipients it pays, under the DRep the address was delegated to at the epoch boundary where it was ratified, using that DRep's last vote in force then. A DRep with no vote in force then puts it in "Abstained or no vote". An address not delegated then: the withdrawal is not counted. A DRep the address delegated to before or after that boundary does not count, whatever it voted, and a vote the DRep replaced does not count. The Yes, No and Abstain counts together are the voted subtotal. The card is not required to equal the Impact list, which stays votes cast while delegated (section 6). **Votes by type of action uses the same unit and the same rule**: each action once, under the DRep delegated to at that boundary. The card follows the DRep filter.

   **Actions that were never ratified, on Votes by type of action: decided, 21 November 2026.** Asked whether an expired or dropped action counts under the DRep delegated to when it expired or was dropped, an open action counts under today's delegation, and an automatic option isn't counted, Darlington answered: "Yes". So, each still counted once: (i) an action that **expired or was dropped** counts under the DRep the address was delegated to at the epoch boundary where it expired or was dropped, by that DRep's last vote in force then; (ii) an action that is **still open** counts under the DRep the address is delegated to today, by that DRep's vote in force now, and moves if the delegation or the vote changes before the action closes; (iii) an address on an **automatic option** (Always abstain, Always no confidence) at the boundary that applies, or today for an open action, counts as not delegated, and the action is not counted. The treasury card is not touched by (i) and (ii): it counts only enacted withdrawals. The answer was given for Votes by type of action; that an automatic option at the ratification boundary also keeps a withdrawal out of the treasury card follows from "under the DRep"; it was not part of his answer and is accepted as the rule: decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own") (section 12, row 11). API item 16 (section 16.3) returns its counts by this rule, and the acceptance line for this card is read with it.
3. The card has an info bubble (spec 03, section 3.1) that says what the amounts mean, since "approved" here is the DReps' vote and not the address's own. **Its first sentence is decided (Darlington, 21 November 2026: "Okay, this is fine"):** "Each amount is the sum of the treasury withdrawals that were enacted, each counted once under the DRep this address was delegated to when it was ratified." It replaces the first sentence on the boards, "Each amount is the sum of the treasury withdrawals that were enacted while this address delegated, grouped by how its DRep at the time voted.", which was written before the counting rule was decided. The bubble's other sentences stay as drawn, and the sentence of item 5 is its last. Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): the three `Impact: explanation open` boards open the bubble with the decided sentence, and no text on page 16 still says "while this address delegated" (section 16.5).
4. An address on an automatic option, one that never delegated, and the loading and failed states show neither card.
5. **One line on the page says that the cards and the list can differ.** **Decided as written (Darlington, 21 November 2026).** It is a caption under Votes by type of action and the last sentence of the treasury card's info bubble: "These totals count each governance action once, under the DRep this address was delegated to when the action was ratified. The list shows every vote cast while delegated, so the two can differ." Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)), in both places (section 16.5).
6. **Still to check; none of these is stated as fact.** (a) That the ledger counts the delegated stake of the DRep voting body by the delegation at the epoch boundary where an action is ratified, so that the rule matches what the stake did: for the governance-literate reviewer the tally rules of section 7.2 already wait on. (b) That the API can supply it. The backend has a ratification epoch for each action and a record of when an address began each delegation, but whether both are complete is not confirmed, and it keeps only a DRep's latest vote on an action: for a builder ([UI Build 8.4](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/322)). Both checks stay as they are and now also cover the boundary where an action expired or was dropped (item 2): (a) asks the same of the ledger at that boundary, and (b) asks whether the backend holds the epoch in which an action expired or was dropped as completely as the ratification epoch, with the delegation history and the replaced votes. What was point (c), the never-ratified actions and the automatic option, is no longer a check; Darlington decided it on 21 November 2026 (item 2).

### 16.5 Drawn at revision 1693: the treasury info bubble and the caption

Drawn under [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) on 21 November 2026. File `1694.io 2.0`, id `567e025f-9099-812e-8008-f346ae1e37b3`, **revision 1693**, written with the guarded writer and read back. Page `16 Activity and governance` (id `f50c718d-933a-517e-8668-9d0c7e74a4a8`) holds 186 boards, as before: none was added and none removed.

| Board | Id |
| --- | --- |
| [`Impact: explanation open — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=bdec75ef-f7bc-55fb-954f-8111803b5b3d) | `bdec75ef-f7bc-55fb-954f-8111803b5b3d` |
| `Impact: explanation open — 375 — light` | `87a7be6e-9379-59d3-9ece-e3f1dca9ca89` |
| `Impact: explanation open — 1280 — dark` | `ef4a58a7-ce5a-520e-bad9-313f9d897a46` |
| `Voter impact: explanation open`, on page `12 Prototype` | `ed0f5301-d214-5e0d-8e60-67e10063aa70` |

1. **The bubble** on "Treasury withdrawals that passed" starts, character for character, with the sentence of section 16.4, item 3, and its last sentence is the line of item 5. Its other sentences are as they were. At 1280 px the bubble sits under the card's title, which takes two lines.
2. **The caption under Votes by type of action** also said "while this address delegated". It is replaced by the line of item 5 on every Impact board: 26 boards changed, the language boards among them, where the line is an unreviewed draft translation.
3. The copy of the open bubble on page 12 carries the same two sentences (read from the read-back of revision 1693).
4. **Also changed on this page by the same pass:** the info bubble's icon is 20 px in its 24 px button; the voter page's `h1` is linked to `title-xl-mono` at weight 400; heading layers are named with their level; the header, footer and mobile menu are those of [spec 03](03-design-system-and-shell.md), section 4.2 (spec 03, section 11.2).

The Timeline of an automatic option is drawn on page `15 Profiles` ([spec 06](06-profiles-and-metadata.md), section 16.6).

**Not drawn, and open:** the bubble is drawn open at 1280 px light, 375 px light and 1280 px dark only, in English; the translations of the caption are unreviewed drafts; the two checks of section 16.4, item 6 stand; no independent design review, and Darlington has not seen these boards. #406 has published 870 unreviewed language-draft boards (174 scoped #367 sources × five languages) at the existing source widths/themes on new review pages 20–24. Native rendering and changed-board text fit have passed after the revision-1933 footer correction; final whole-file checks and the native validator gate remain pending. These review boards intentionally have no prototype interactions; community language review remains open. See [the #406 completion record](406-design-cleanup-completion.md).

**Checks.** The build as written passed the whole-file audits with no failure, and the writer verified the read-back against the build ([spec 03](03-design-system-and-shell.md), section 11.2). The checks on the read-back, Penpot's validator, the native renders and the two prototype clicks are in [spec 09](09-budget-proposals.md), section 19.4a: none failed, 1,221 of 1,221 new or changed boards rendered, and both clicks landed. The pass ended at revision 1736 after two further writes, which changed no board of this document (spec 09, section 19.2d).

## 17. Amendments, 29 November 2026: the Timeline tab against the timeline API

Design pass on [#329](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/329). The Timeline boards were drawn before the timeline API of [#321](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/321) existed. This section records where the API differs from what sections 3, 4 and 16 assumed, and what the tab does in each case. Boards read at Penpot revision **2245**; code read on `release/2.0.0` at `89d338d5`. No board was changed in that original pass. The redraw is now recorded in section 22; this document still does not validate the built application.

### 17.1 Decisions

Darlington answered five questions on 29 November 2026 ("1. ok 2. ok 3. events 4. ok 5. yes to all 3"), each put to him with a recommendation.

1. **The source line without an update time.** The API returns no update time and no record epoch while no sync marker covers votes, delegations, notes and profile events together (`updatedAt: null`, `epoch: null`, `freshnessReason: "timeline_sync_marker_unavailable"`); it returns the chain tip as `chainEpoch`. The line then reads "Chain epoch 594 · time of last update not available". "Current epoch" on an epoch group uses `chainEpoch`. With an update time the line is as in section 4, item 1.
2. **The cursor in the address.** The API reads a cursor as "start at this epoch and go older". The address therefore holds the cursor that fetched the last page loaded, which is the newest epoch of that page, and not the oldest epoch loaded: opening the link shows the page the sharer was reading, with "Load newer activity" and "Back to latest" above it. The address is written with `replaceState`, so Back leaves the tab and does not step through loads. This replaces the wording in section 3.
3. **The count beside an epoch counts events.** A bundle counts each of its members, as the API does in its 20-event minimum and in `matchingEventCount`. An epoch with two votes, a note and a bundle of 14 reads "17 events". The boards count rows ("4 events") and are to be redrawn.
4. **Turning the last chip off.** No `category` parameter means all three, so turning off the only chip that is on shows all three again. The page announces it: "All three kinds are shown again. A timeline always shows at least one."
5. **Three things the API returns that the boards do not draw:**
   - **Retirement.** "Profile · on chain", title "Retired as a DRep", "View transaction ↗".
   - **Who a note is shared with.** A note entry shared with delegators only carries the mark "Delegators only", and the owner's private note "Only you", as on the Notes tab ([spec 08](08-notes-and-publishing.md), section 4). A note shared with everyone carries no mark.
   - **Votes with no recorded time.** When `completeness.unplacedVoteCount` is above zero and votes are shown, one line follows the list: "3 votes have no recorded time and are not placed on this timeline. They are counted in Activity in numbers and listed on the Votes tab.", with "Votes tab" a link. Not shown for an automatic option.

### 17.2 Rules that follow, no decision needed

6. **What a load adds.** The API adds whole epochs until it has at least 20 events, so the line under the button reads "Showing epochs 594 to 590. Each load adds whole epochs, at least 20 events at a time." The announcement gives the number added and the epochs: "21 events added, epochs 589 to 585."
7. **Focus on the last load.** When a load removes the button, focus moves to the start-of-record line (`tabindex="-1"`) and the announcement ends "This is the start of the record." On every other load focus stays on the button.
8. **Profile entries and the chips.** Registration, retirement, metadata update and claim are shown only when all three chips are on; the API tags them `profile` and no chip selects them.
9. **What a filter change announces.** The count for the whole record under the filter, from `matchingEventCount`, once the response arrives: "Showing delegations and notes. 171 events in the record."
10. **No net stake.** When `netLovelace` is null the bundle summary leaves out the net part ("9 joined · 3 left"), and Net voting power in Activity in numbers reads "Not available".
11. **No registration epoch.** When `registrationEpoch` is null the last line reads "Start of the record. The earliest activity on record is in epoch 508.", from `recordStartEpoch`.
12. **Heading level.** The title of a vote or note entry is an `h4` under the epoch's `h3`. The compact card (section 7.3) takes its heading level from the page.
13. **Order in an opened bundle.** Members arrive newest first; the component sorts them by amount, largest first (section 16.2, item 2).
14. **Target size.** Chips stay 36 px high and the load buttons 40 px as drawn; the area that takes a pointer is at least 44 px high.

### 17.3 What production does not supply yet

- **Stake changes.** `completeness.stakeChanges` is `"unavailable"`: there is no stake per address per epoch in the database, so no "Delegated stake increased" or "decreased" entry and no "· N changed stake" appears outside fixtures. Section 16.2 stands as the design. No ticket covers this data; [#441](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/441) stores stake per DRep, which is different data.
- **Where a delegator came from or went.** Often `unknown`; the third line is then left out (section 16.2, item 5).
- **The age of the record.** Item 1. The stale state of section 10 cannot occur until the API returns an update time.

### 17.4 Evidence and what was not checked

- A standalone prototype built on the token values, with fixtures in the shape of the API response: thirteen states at 1280, 1024, 768, 375 and 320 px, light and dark, 130 renders in Chromium on 29 November 2026. None scrolls sideways, no text is clipped, and computed text contrast is at least 4.5:1 in all of them. Sixteen scripted checks of the chips, the disclosure, the bundle, loading older activity, a shared link, the side column and keyboard order pass.
- Compared by eye with boards `Timeline — 1280 — light`, `Timeline — 768 — light` and `Timeline — 375 — light`, rendered at revision 2245.
- Not checked: the live API (what production returns is taken from the code and `docs/implementation/321-timeline-api.md`); a screen reader; zoom; the five other languages; the ui-sdk components, which the prototype does not use. No independent design review.
- Drawn by [#443](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/443) at Penpot revision **2494**: the event counts, retirement, note marks, unplaced-vote warning, unknown update time, no-net and unknown-registration examples, and the whole-epoch loading caption. Board links, source and checks are in section 22.
- The new sentences are drawn in all six languages; the five non-English versions are drafts awaiting [#336](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/336).

## 18. Tally amendments, 29 November 2026 (#439)

These decisions were made by Darlington on 29 November 2026 after the [tally-row design pass](https://qm.2lovelaces.io/files?file=63b32a6c650e402790df395a1c044499), and supersede earlier sample figures and the claim in section 10 that the info-action sentence was already drawn. Application code is unchanged. [UI Build 8.10 (#328)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/328) implements the rows; [#438](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/438) supplies seated counts.

1. Yes and No samples add up to 100, using the ledger denominator and counting eligible non-voters as No, with the three pool exceptions in section 7.2. The sentence is mandatory beside the decorative bar.
2. Null percentages (or missing committee seated counts) show "Tally unavailable", keep the threshold part and draw no bar or cast counts.
3. The committee sentence uses seated Yes, No and Abstain on the same basis as its percentage; an abstention is explicitly named. With no abstention that part is omitted.
4. Thresholds retain up to two decimals with trailing zeros dropped. Unknown tally state is labelled "Tally", not open or final.

### 18.1 Source, regeneration and coverage

Penpot file `1694.io 2.0` (`567e025f-9099-812e-8008-f346ae1e37b3`), page `16 Activity and governance` (`f50c718d-933a-517e-8668-9d0c7e74a4a8`), read at **revision 2245**, written and read back at **revision 2355**. The 186 board ids and existing interactions are retained; no application, token library or other Penpot page is changed.

The external generator's `activity.py` sample data and tally helper are corrected. Its old full-page base predates later hand edits, so this run uses the new `tally439.py` incremental projection of the verified live page: regenerate the tally sentences and segments, append the common state fixtures to the five existing reference sheets, and move their footers and following canvas rows down. It does not overwrite later unrelated design edits with that old base. [Generator, fixtures and tests](https://qm.2lovelaces.io/files?file=f0096228f8dc4564ad987931bdc16223) are the durable source for this change; full-page rebuilding from the old `base.json` remains unsafe until reconciled with the live file.

| Existing reference sheet | Board id |
| --- | --- |
| [1280 light](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=25c054ff-2f22-582d-a1dd-125810defe07) | `25c054ff-2f22-582d-a1dd-125810defe07` |
| 1280 dark | `f06c9143-1370-5577-b199-7e4abad67e07` |
| 768 light | `a4882d08-2bff-5748-ac7e-aad15e416f00` |
| 375 light | `38dbe4db-eed5-5026-a44f-856a1b23d4c2` |
| 375 dark | `45afbfba-2d20-5129-a3d4-22ca6e9c6316` |

All five sheets retain the full/compact reference cards, bootstrap and non-voting-body examples, and add eleven common samples: open; final; muted; info action; threshold unavailable; percentages unavailable with known threshold; percentages and threshold unavailable; unknown tally state; seated committee with one abstention; zero Yes; all Yes without abstention. The zero and all-Yes samples prove that the absent segment and its gap are not drawn. The committee-abstention bar uses 5/6 Yes, not 5/7. These added reference examples are English; the correction of existing percentage and committee samples covers all six existing languages. Translations remain drafts, not community-approved.

### 18.2 Verification and limits

| Layer | Result and scope |
| --- | --- |
| Read-back and preservation | Pass at revision 2355: 56,395 objects; intended attributes and parsed SVG path geometry match the projection; original layer order and all 186 board ids retained. Other page pointers, page order, colours, typographies and components unchanged. The first writer's strict string comparison stopped on 450 SVG path serialization differences; independent parsing verified their geometry to 0.000001 px, not a blind retry |
| Structural regression | Pass: 506 percentage sentences across six languages; 849 tally tracks fill correctly with the two-pixel gap, minimum segment widths and correctly placed or absent marks. All eleven added states on each of five reference sheets; zero overlapping canvas boards |
| Native rendering and fit | Pass: [24 native Penpot renders at revision 2355](https://qm.2lovelaces.io/files?file=7a7a71cb173b435fbab2adc050d3df25), covering the five reference sheets, Votes at 1280/768/375/1536, all six existing languages at 1280 and 375, light/dark representatives and two shifted downstream boards. 1,001 DOM text blocks measured, zero fit failures. Cached text rendered as paths has no DOM text-box measurement; this is not a whole-file text-fit claim |
| Rendered critique | All five new-state appendices inspected at native size after correction: labels, sentence wrapping, alignment, bar filling and theme readability reviewed. Initial reference renders exposed 22 fit failures from cloning a mono text style; corrected to existing body/label styles with font-weight-aware measurement and re-rendered to zero |
| Muted contrast | Token-based secondary text contrast: 6.93:1 on raised and 6.08:1 on sunken surfaces in light; 7.64:1 and 8.80:1 in dark. All exceed 4.5:1 |
| Generator checks | Four retained unit/integration tests pass, including the actual full generator samples; the five reference-sheet rebuilds report no overflow or text overlap. Black/Ruff and Python compilation pass for the new offline tooling. Legacy generator imports emit pre-existing unclosed-file ResourceWarnings; application suites/builds are not run because no application package changes |
| Behaviour and parity | Static rows introduce no interaction. No screen-reader, live-chain or implementation-parity claim. Remote CI not checked; no remote job triggered manually |

The retained [offline page checker](checks/tally_decisions.py) accepts a page-16 JSON export and checks complementary sample sentences in all six languages, seated committee sentences in all six languages (Yes, No and any abstention add up to the seated total, and the bar matches the seats), track filling/minimum segment width/gaps, and the required state text on all five reference sheets. Run it with `python3 docs/specs/ui-ux/checks/tally_decisions.py page16.json`; its own tests run with `python3 -m unittest discover -s docs/specs/ui-ux/checks`. Its baseline run on revision 2245 fails on the old "64.2% Yes · 5.1% No" sentence. Generator unit tests cover localized replacements, committee non-voters, threshold precision and tiny/zero/full-width segments. Counts are not proof of visual quality; native render and fit results are recorded separately.

No runtime interaction is introduced by these static rows. Screen-reader testing, production accessibility conformance, community-language approval, implementation parity and live evaluation-epoch data remain outside this design amendment. Historical evidence in sections 14–16 is not a claim that these new states were checked at those old revisions.

### 18.1 Remaining-page completion, 29 November 2026 (revision 2397)

The follow-up in [#439, note 62615](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/439#note_62615) is completed against a fresh **revision 2387** snapshot. The ten page-scoped writes were read back exactly at **revision 2397**. This changes design sources and evidence only, not application code. Page 16, all existing board IDs, prototype destinations and unrelated shapes are preserved. Later Timeline and Votes amendments in sections 19 and 20 remain authoritative; this tally correction is not the Votes redraw of #453.

| Page | Corrected sentences | Boards with tally changes |
| --- | ---: | ---: |
| 12 Prototype | 67 | 20 |
| 18 Budget proposals | 190 | 96 |
| 19 Budget proposals: languages | 70 | 50 |
| 20 Deutsch draft | 84 | 27 |
| 21 Kiswahili draft | 84 | 27 |
| 22 Tiếng Việt draft | 84 | 21 |
| 23 日本語 draft | 90 | 27 |
| 24 简体中文 draft | 84 | 27 |
| 25 Governance actions | 162 | 107 |
| 26 MBOs and Groups draft | 2 | 1 |
| **Total** | **917** | **403** |

**Decisions taken conservatively for the remaining samples.** Four `0.0% Yes · 0.0% No` rows have no known denominator and become `Tally unavailable · threshold 67%`, without a bar, mark or counts. A genuine zero Yes with a known denominator stays zero Yes and 100 No. A rounded 3.4/96.7 pair becomes 3.4/96.6: the generator rounds Yes once and derives the displayed No as its complement, not a second independently rounded fraction. Old committee samples have no stated abstention, so their unvoted seats go into No. Already explicit abstention samples on page 16 are untouched. The near-threshold Yes-rounding question in [!689 note 62474](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/689#note_62474) remains a separate product decision; this correction neither changes the one-decimal rule nor infers ratification from rounded sample text.

**Safe source and reproduction.** The [corrected generator and guarded projection methods](https://qm.2lovelaces.io/files?file=0625a7bede3d44fb9fe119ee89b2dbe7), source commit `0c8e2d6`, retain the external-generator layout and repo check fixtures. Its fonts are in the [resolved project-font bundle](https://qm.2lovelaces.io/files?file=f4293866266840d38c5094953f3594c0). The [before snapshots and exact page readbacks](https://qm.2lovelaces.io/files?file=4961a99637b74529a91da0e18f1d9391) retain the initial file metadata and write receipt. The stale `base.json` was not rebuilt or written. Two foreground transport limits were reconciled by comparing live pages to the exact before/after plan before continuing; no completed mutation was blindly replayed. Every page was written atomically with a revision check, and every intended attribute and final layer order was verified.

| Layer | Result and limits |
| --- | --- |
| Whole-file structural scan | All 27 pages scanned using the initial snapshots plus exact changed-page readbacks. 1,433 percentage sentences and 2,387 tally tracks pass; no remaining recognized old pairs, zero/zero sentences or inconsistent seated totals. The unchanged page-16 check still passes 506 percentage sentences, 849 tracks and five reference sheets |
| Geometry | Both positive segments fill the track with exactly a 2 px gap and at least 4 px per segment; a zero segment is absent. Threshold marks are positioned on the whole track and absent for info actions/unavailable rows. Existing localized 4/17 px sentence-to-track spacing is preserved, not silently standardized to the usual 6 px |
| Native render and critique | [18 native Penpot renders at 2397](https://qm.2lovelaces.io/files?file=0f1e5c8b2a6b4de1b90d87459ee5f95e), covering all ten changed pages, all six languages and representative 375/768/1280/1536 light/dark forms. 1,701 DOM text blocks measured, zero fit failures. Nineteen [native tally crops](https://qm.2lovelaces.io/files?file=7c8fd55a17354214a1540a2343c7ba4f) inspected for wrapping, alignment, gaps, threshold position and unavailable/info rows; no open visual finding. Cached text rendered as paths is not included in DOM measurement. This is not visual review of all 403 boards |
| Standalone prototype | The [retained tally prototype](assets/tally-prototype.html) now uses seated counts with explicit abstentions, complementary segments and no obsolete Yes-only alternative. Eleven states, 27 body rows, at 1280/1024/768/375/320 in both themes: ten Chromium layout runs, no horizontal overflow, clipped tally text or runtime error, geometry checks pass, minimum measured tally-text contrast 6.08:1 light and 8.80:1 dark. This checks the standalone #328 tally sheet, not a claim that every later Timeline/Votes prototype is rebuilt |
| Local tests | Eleven repo-side unit tests, ten external-generator tests, standalone browser checks, Black/Ruff and Python compilation pass. The full generator check reads 1,407 actual recognized tally samples. Legacy generator imports still emit existing unclosed-file ResourceWarnings. Application suites/builds are not run: no application package changes |
| Preservation and limits | Exact readback verifies the scoped deltas, stable IDs, layer order and unchanged interactions. No new controls are introduced. Whole-file prototype journeys were not executed; production screen readers, community translation approval and application parity remain unverified. Remote CI not checked; no remote/manual job triggered |

The [retained evidence index](evidence/439/README.md) links machine-readable scan, projection, write and render results. For all-page exports run `python3 docs/specs/ui-ux/checks/tally_decisions.py --all-pages <directory>`. The original single-page command remains strict about page 16 and its five reference sheets. Browser checks run with `python3 docs/specs/ui-ux/checks/tally_prototype.py` after installing Python Playwright and Chromium; `CHROMIUM_PATH` can name an existing browser binary. Old revision receipts above remain historical evidence, not instructions to replay a stale write.

## 19. Amendment, 29 November 2026: the Timeline's entries on the home page and on Pulse

Decided by Darlington on 29 November 2026: Recent activity on the home page, and later Pulse, reuse this document's timeline presentation ([spec 03, section 5.4](03-design-system-and-shell.md#54-recent-activity-in-the-timeline-presentation-29-november-2026)). No board on page 16 changed and nothing in sections 4, 16 or 17 changes for a DRep's own Timeline.

1. **The epoch group, the rail and the vote, note and delegation entries are shared parts.** They are built once ([#329](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/329)) and take their data as properties, so that a list of many DReps can use them.
2. **Two options, both off on a DRep's Timeline.** The entry can name its DRep on a line under the origin line, and every kind of entry can show its time. Spec 03, section 5.4, items 5 and 6, give the rules.
3. **The count beside an epoch is optional** and is left out where the list is not an epoch's whole record.
4. **Accessible names of the repeated links** include what the link is about, on the Timeline as on the home page (spec 03, section 5.4, item 12), and stacked links keep separate 44 px areas (item 13).
5. **The epoch heading stays in view** (decided by Darlington, 29 November 2026: "the epoch dividers should also be sticky and push the other epochs out"). While any of an epoch's entries are on screen its heading, with the rule, the dates and "Current epoch", stays at the top of the list's visible area (`position: sticky` inside the epoch's group), on an opaque page-colour background so entries pass under it. When the group ends, the next epoch's heading pushes it out; two headings are never stacked. It is a part of the shared epoch group, so it applies on a DRep's Timeline, on the home page and on Pulse. It sits below anything else fixed to the top of the window. The list sets `scroll-padding-top` to the heading's height so that a focused link or a target of a jump link is never hidden under it (WCAG 2.2, 2.4.11). The heading is not duplicated in the markup and stays one `h3`. It cannot be drawn on a still board; the home prototype shows it.
6. **The Timeline scrolls without end, upward and downward** (decided by Darlington, 29 November 2026: "endless scrolling is pulse and drep profile timeline only"). On a DRep's Timeline the buttons Load older activity and Load newer activity of section 4, item 5, and section 17 are replaced: whole epochs load on their own as the reader nears either end of what is loaded, older ones below with the timeline API's epoch cursor and `loadDirection=older`, newer ones above with `loadDirection=newer` when the tab was opened at a cursor. What section 17 says about the range that is showing and the start of the record stands; what it says about the cursor in the address is replaced by item 7. The requirements are those of Pulse: epochs added above do not move what is on screen; focus does not move; a failed load shows a line with Try again at that end and keeps the list; a load is announced politely; the footer stays reachable, so a load waits for the reader to reach the end. The home page does not page. Not drawn and not in the home prototype.
7. **The address follows the reader, and a shared address opens at that place** (decided by Darlington, 29 November 2026: "endless scroll should update the url and jump to that section if shared"). On a DRep's Timeline, as the reader scrolls, the address is rewritten in place (`replaceState`, no history entry for each epoch, so Back leaves the page) to carry the epoch whose heading is in view, in the cursor parameter the tab already uses. This replaces section 17, item 2, where the address held the cursor of the last page loaded. At the newest epoch the address has no cursor. Opening an address with a cursor loads that epoch, scrolls to its heading, clear of anything fixed to the top, and moves focus to the heading; older epochs load below and newer ones above without moving it, and "Back to latest" is offered. An epoch that does not exist for this DRep opens the nearest later one and says so. The Show filters stay in the address beside the cursor; changing a filter drops the cursor and returns to the top. The server renders the epoch the address names, so a shared link and a crawler get that content without script. On Pulse the same holds with the position of one entry, `?at=<anchor>`, as decided on 21 November 2026 ([#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273)); each epoch heading there is also a link to its own position.

**Approval boundary for item 7:** Darlington’s quoted decision confirms URL tracking and shared-position opening. The nearest-later-epoch fallback, resetting position on a Show change and offering Back to latest on cursor opening were proposed by Q, not approved by that quotation. Darlington approved them on 30 November 2026 ("I approve") after reviewing the #454 design in section 23, so all three are now decided.

## 20. Votes amendments, 29 November 2026: record scope, open unvoted actions and stable action links

Approved by Darlington after the [approved Votes design handoff](https://gitlab.2lovelaces.io/voltaire/www.1694.io/uploads/1ea519f861f2d7fe3d536f7248dee9d6/1694-331-votes-design.html). This section and the updated sections 3 and 5 supersede conflicting older board copy, not the ledger tally decisions in section 18. The application is not changed by this documentation MR.

### 20.1 Display and URL rules

1. **Invariant summary.** “Closed actions · since registration”, with supporting text: “Counts actions that closed while this DRep was registered. Open actions and list filters do not change these figures.” Re-registration periods are respected. The four categories remain Yes, No, Abstain and Did not vote, over closed eligible actions only. A list’s open actions are not added to that denominator. `totals: null` means unavailable, not zero; `no_closed_actions` means a genuine zero record and no divided-by-zero bar.
2. **Absence wording.** Known open: “Not voted yet” and “This DRep has not voted on this action yet. Voting is still open.” Known closed: “Did not vote” and the existing sentence. Unknown status: “No vote recorded”, with an honest unknown-status sentence. All are hollow and muted without a vote date or rationale. They use the single `did_not_vote` filter and never count as Abstain. The select label is “Did not vote / not voted yet”.
3. **Stable target.** Keep `?action=<canonical gov_action1 ID>#action-<ID>`, preserving locale and network. Clear `vote`, `actionType` and `status`, then resolve the target’s page server-side against the unfiltered eligible record and its exact deterministic order. Load that five-row page, reveal the vote rationale if it exists and focus the target article (`tabIndex=-1`, visible focus, no header occlusion). No anchor alone or client-side page scan is sufficient.
4. **Navigation lifecycle.** Resolve on target entry/change, not every render or background refresh; do not repeatedly steal focus. A filter change resets page 1 and announces the action count without moving select focus. Pager/filter navigation removes the target parameter and fragment; Back restores URL state and the target journey. The locator returns the target's rank and five-row page in one response (section 20.4), so there is no separate page fetch to reconcile; if the order changes later, the next target navigation or retry calls the locator again rather than announcing absence.
5. **Recovery.** A successful lookup that cannot find an eligible action says “Action unavailable” with an explanation and “Show the voting record”, clearing target and all three filters. A failed request remains a retryable lookup failure, never confirmed absence. An out-of-range page offers the first page while preserving valid filters. No silent page-1 fallback.
6. **SEO and source honesty.** Retain the existing bare Votes-tab canonical for pages, filters and target variants. Real page anchors retain locale and valid filters. Public summary and permitted rationale excerpts must exist in the script-stripped response. Rationale comes from the vote’s verified anchor, not the proposal’s explanation; missing/unverified metadata is not a fabricated rationale.

### 20.2 Implementation and ticket ownership

- [UI Build 8.32](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/452) supplies server-side action-page lookup, reusing existing eligibility, alias handling and ordering. The proposed locator wire contract is a recommendation in that ticket; record the final contract there and here. The stable product URL above is decided.
- [UI Build 8.33](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/453) reconciles the live Penpot Votes family, changed generator source and retained prototype. It is scheduled before the tab build for comparison; the written rules win until boards are redrawn, so this is not a hard application blocker.
- [UI Build 8.13](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/331) implements the summary, filters, display copy and target consumption. [UI Build 8.14](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/332) owns recovery and null/zero/unknown states; [UI Build 8.18](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/336) owns message-file/community-language review; [UI Build 8.19](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/337) verifies the built journeys, keyboard/screen reader, both networks and server-rendered public content. Reuse these tickets rather than duplicate their work.

### 20.3 Evidence and limits

- [Reconciled Votes prototype](https://gitlab.2lovelaces.io/voltaire/www.1694.io/uploads/276b473fa5ac8f042423e79081d28b37/1694-331-votes-prototype.html) uses synthetic titles, IDs, dates and thresholds. It is standalone HTML, not React component or production API parity.
- Prototype v2 corrects the earlier #331 illustrative tally to section 18: Yes/No segments, ledger-complementary percentages and explicit 7 seated = 5 Yes, 1 No, 1 Abstain, whose Yes share is 5/6, not 5/7. Thresholds in these samples are illustrative; production uses the applicable per-body thresholds. The full tally state suite remains #328/#439, not a claim of this page prototype.
- 70 Chromium layout renders: seven states × 320/375/768/1024/1280 × light/dark; no horizontal overflow or runtime errors. 19 v2 behaviour checks pass, including target page/filter clearing/focus/rationale, Back, missing-target recovery and corrected committee samples. Actual rendered review covers desktop light, mobile dark and dark long-content target. This is not a full visual audit of every combination.
- Historical #331 design pass only (superseded for source parity by #453, section 20.5): live Penpot file inspection timed out; no current revision or board parity established and no shared board changed by this amendment. [#453](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/453) records the new read/write revision and rendered evidence when completed.
- No production backend calls, React implementation comparison, screen reader, six-language review, Safari/Firefox or script-stripped production test ran for this prototype. These remain explicit acceptance gates, not passes inferred from the standalone page.

Current prototype v2 raw layout and behaviour evidence: [70 renders and 19 checks](https://qm.2lovelaces.io/files?file=987687e65d9940af8a999c8435e3bf40). The [applied design handoff](https://gitlab.2lovelaces.io/voltaire/www.1694.io/uploads/1ea519f861f2d7fe3d536f7248dee9d6/1694-331-votes-design.html) records tracker assignment, order and remaining gates.


### 20.4 Server locator contract (#452, 30 November 2026)

The implementation chooses the single-snapshot option required by [UI Build 8.32](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/452); this does not change the approved navigation or focus design in 20.1, whose item 4 now points here instead of a separate page fetch. The Votes tab is built separately by [UI Build 8.13](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/331).

`GET /dreps/:voterId/gov-actions-votes/locate?actionId=<canonical-id>` takes exactly one lowercase, checksum-valid CIP-129 `gov_action1…` ID (32-byte transaction hash plus a minimal one- or two-byte index, matching the existing link helper's 0..65535 range). Missing, malformed, repeated, uppercase or noncanonical input returns HTTP 400. List controls, including `vote`, `actionType`, `status`, `page` and `perPage`, are stripped and cannot narrow resolution.

The HTTP 200 response is a discriminated union:

```ts
{ actionId: string, found: true, currentPage: number, itemsPerPage: 5,
  page: DRepGovActionsVotes }
// or, only after a successful query confirms no eligible target:
{ actionId: string, found: false, currentPage: null, itemsPerPage: 5,
  page: null }
```

`page` is the ordinary votes-list response with five rows, unfiltered totals and provenance. It is not another URL to fetch. Rank and rows are selected in **one PostgreSQL statement snapshot**, sharing the existing aliases, latest-vote deduplication, lifecycle eligibility and `order_time DESC NULLS LAST, id ASC` ordering. The summary remains closed-while-registered and unaffected by filters or the locator. Tallies and freshness keep the ordinary list endpoint's separate-read semantics; only rank and membership are guaranteed atomic.

**#331 consumption:** call `locateDRepGovAction(voterId, actionId, signal?)` from `frontend/src/services/requests/getDRepGovActionsVotes.ts` on target entry/change. Clear conflicting URL filters and render the returned `page` directly. Do not immediately fetch the ordinary list endpoint for `currentPage`, which could observe a newer rank. Preserve that atomic page for the target landing, then open the available vote rationale and focus once as in 20.1. A new target navigation or explicit retry calls the locator again and gets the current rank; cancel an obsolete request or ignore its result. A transport error or HTTP 503 is retryable lookup failure, never "Action unavailable". The response is `Cache-Control: no-store`.

The server ranks all eligible actions before matching **only** `proposals.id`. No title, vote transaction, metadata anchor or client page scan is involved. A materialized ID/rank set is computed once, with at most five rows enriched. Query count and ranking work do not grow with target page depth: a cached-freshness successful lookup uses one record query and two bounded tally reads, plus the existing fixed alias-resolution queries; a cold freshness cache adds one database read. Absence omits tally reads. This is not an O(1) total-record-size or measured production latency claim.

Acceptance evidence: `backend/src/governance/drep-votes.sql.spec.ts` covers 1/5/6/10/11 boundaries, ties, null order times, alias and voter-role rules, registration windows, absent/ineligible targets, movement and query count. `backend/src/drep/drep.votes-query.spec.ts` and `drep.votes-locate.spec.ts` cover schema and real HTTP validation/failure behavior. `frontend/src/tests/drepVotesApi.test.tsx` covers the request adapter, atomic page, cancellation and failure/absence distinction. Built navigation, rationale, focus and recovery remain #331/#332/#337 acceptance, not inferred from these server tests.


### 20.5 Votes redraw completed, 30 November 2026 (#453)

This applies Darlington's approved #331/#332 display/recovery rules and the 30 November mobile-filter decision; it does not approve application behaviour or community translations. The existing Votes frame and reference/tally anatomy are retained, not regenerated from the unsafe old generator base.

**Live source.** File `567e025f-9099-812e-8008-f346ae1e37b3` was read at **2519** and verified at **2700**. Page 16 retains all **49 existing Votes boards**, updates 43 of them, and adds **51** native recovery/filter boards. Page 12 retains and updates its two existing Votes prototype boards. All original object/board IDs, component references and interactions are preserved. Exact read-back, revision-fenced writes and file pointer/library comparison show only these two pages changed. Existing unrelated pages, library colours, typography and component masters are unchanged.

**Durable sources.** The [complete final source, snapshots, receipts and 102 native renders](https://qm.2lovelaces.io/files?file=fe01e94455234d37ae269520c0fbbf61) is the current handoff, including the incremental planner, native card/language projections, measured-fit corrections, independent sidebar/dark-component correction, guarded writer and read-back verifier. Historical receipts inside it are evidence, never instructions to replay a stale write. Fonts remain the existing [project font bundle](https://qm.2lovelaces.io/files?file=f4293866266840d38c5094953f3594c0). The old `base.json` was not rebuilt or written. The [matching retained standalone prototype](assets/votes-prototype.html) is also [available directly](https://qm.2lovelaces.io/files?file=f12bd73669b24268b2e0ee4f03ee4b8b).

| Native coverage | Treatment |
| --- | --- |
| Existing 49 Votes boards | Default, owner, rationale-open, long-content, Preview, loading, eligible-empty, no matches, failure, stale and reference-missing; retain existing 375/768/1280/1536, light/dark and language variants |
| 15 added state families, three boards each | Checking, refresh failure, stale plus failed refresh, page past end, unavailable summary, genuine zero closed actions with open eligible rows, unknown-status absence, open absence, unavailable tally, rationale loading/failure/missing, confirmed missing target, lookup failure and focused target; 1280 light/dark and 375 light |
| Six added absence-filter sheets | 375 light, English and five language drafts: closed/open/unknown hollow forms without vote dates or rationale; one `did_not_vote` option. German wraps below its label and the select grows. These compare three lifecycle variants of the same illustrative reference, not one live result set. Drafts are not #336 approval |
| Two retained page-12 Votes boards | Summary/list-count reconciliation without changing existing viewer destinations |

The invariant summary explains closed-while-registered eligibility and exclusion of open actions/filters. Native fixtures show 48 eligible actions (46 closed plus two open) while the record summary remains 41 votes on 46 closed actions; the retained page-12 prototype uses the same distinction. New unavailable/zero compositions remove summary bars/counts rather than treating null as zero; the zero fixture's profile header also avoids a false percentage. Source and stale/failure notice use the same retained success timestamp. The target annotation shows filter clearing, current-page location, available rationale and visible focus; a failed lookup does not assert absence. Both target recovery and out-of-range recovery keep their distinct filter rules. The native existing viewer links are structurally checked; URL/history, scoped retry and focus are executed in the standalone fixture, not claimed as live Penpot or production journeys.

| Verification layer | Result and limits |
| --- | --- |
| Structural/preservation | 100 page-16 Votes boards checked; 84,973 page objects after the additive projection. Original IDs, component references and interactions preserved; no unrelated object changes and no canvas board overlap. Page 12 has 27,555 objects, no additions/deletions. Other page pointers and libraries unchanged |
| Native rendering/fit | 102 unique boards rendered and tied to the final source. 10,621 DOM paragraph blocks measured; zero remaining measured overflow or page runtime errors. Thirty desktop recovery boards re-rendered after sidebar/theme corrections. Nine boards have no measurable painted DOM glyph sample; cached SVG text paths are not DOM-fit or font-conformance evidence |
| Tally regression | Retained page checker passes 761 percentage sentences, 1,320 tracks, six languages and five reference sheets. Complementary percentages, seated abstentions, threshold precision and unavailable/no-bar examples retained. The legacy CLI's separate historical spec-header assertion already fails at the target baseline; the unchanged page-check function was run directly instead |
| Standalone fixture | 160 Chromium layout checks: 20 states × 375/768/1280/1536 × light/dark, no horizontal overflow/runtime errors. Eleven synthetic journeys pass: wrapping, target/filter/page/rationale/focus, no background focus theft, Back restoring the target focus and rationale, failed versus missing target, an unmatched link explaining itself, out-of-range filters, retained provenance matching the native recovery boards, null/zero summary and unknown absence |
| Local checks | 38 design-check unit tests, Python compilation, Black and Ruff pass for retained new checks. Incremental source reproduces the initial projection exactly. Application packages/builds are not run: no application package changes. Remote CI not checked; no manual job triggered |
| Rendered critique | Inspected representative native 375 German/unknown absence, 768 inline filters, 1536 split cards and 1280 dark stale/failure, plus the standalone desktop composition. Corrected summary/paragraph clipping, badge-background/mark sizing, translated body/link collisions, misleading final-tally headings, bright light notice in dark mode and list notices stretching the independent summary. Final representative crops rechecked |

**Coverage omissions and gates.** No claim of a new-state Cartesian product at every viewport/theme/language: added recovery forms are 1280 light/dark and 375 light; added absence-language sheets are 375 light. Other baseline variants remain and were rendered. Native recovery viewer clicks, real chain/API data, script-stripped production HTML, screen readers, zoom and Safari/Firefox were not executed here. The standalone fixture is not a React/ui-sdk or production-parity test. Existing semantic token/component styles are reused; representative visual readability is not whole-file WCAG certification. Production controls must use installed ui-sdk primitives under AGENTS.md. The native focused-card outline is an illustrative drawing cue, not a new shared token; implementation uses the existing `focus-ring` token. #331/#332 implement; #336 owns community review; #337 owns production acceptance. These are separate gates, not fabricated application blockers.

See the [compact evidence index](evidence/453/index.json), [board inventory](evidence/453/boards.json), [requirements contract](453-votes-design-contract.md), [native export check](checks/votes_boards.py) and [standalone journey/layout check](checks/votes_prototype.py). Run `python3 -m unittest discover -s docs/specs/ui-ux/checks` and `python3 docs/specs/ui-ux/checks/votes_prototype.py output.json`. Native checks accept the complete native export and retained inventory, with the before export as the third argument for preservation. The inventory lists the 43 written page-16 boards as `changed` and the six untouched loading/failure boards as `retained`, which must match the before export exactly.

**Review fixes, 30 November 2026.** The `/lido-pr-fix` pass on !717 made the prototype keep its linked-action note (a link to an unmatched action previously landed with no explanation), aligned the stale, checking and refresh-failure provenance with the native boards (20 November 2026, epoch 592), split the six unwritten boards out of `changed`, and replaced hard-coded counts and opaque failures in the checks. The native check still passes against the 2519 and 2700 snapshots in the handoff archive. The repository copies of the prototype and inventory supersede the copies inside that archive.

## 21. Voter Impact amendments, 30 November 2026: layout, loading, the vote card, the automatic option and the API it waits on

Decided by Darlington on 30 November 2026 after the design pass for [UI Build 8.15](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/333), which compared sections 6 and 16.4 and the Impact boards with the impact API merged in [!667](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/667). This section supersedes conflicting board copy and the conflicting lines of sections 6, 10 and 16.4. The counting rule of section 16.4, item 2, and the tally rules of section 18 are not changed. The application is not changed by this documentation MR.

### 21.1 Decisions

1. **Both totals cards stay** (Darlington: "lets keep them and make sure there's a prereq implementation api ticket on the board we will probably roll out dbsync so we can get it via sql if we need to"). Votes by type of action and Treasury withdrawals that passed are built as drawn. The API returns `null` for both today; [UI Build 8.36](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/456) supplies them and is a prerequisite of the tab.
2. **The automatic option keeps its cards** (Darlington: "again lets make the api provide it"). [UI Build 8.37](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/457) lists the governance actions an automatic period counted in. Which actions: those the ledger evaluated at an epoch boundary inside the period (ratified, expired or dropped there), and, for the current period, the actions open now; decided 30 November 2026 by Q under Darlington's delegation, to match section 16.4, item 2. Always abstain reads "Counted as Abstain". Always no confidence reads "Counted as Yes" on a motion of no confidence and "Counted as No" on every other type; that wording follows section 7.2 and waits on the governance reviewer the tally rules already wait on.
3. **"This address has never delegated" is a fact the API must supply** (Darlington: "Let write the implementation for this, via the koios gateway or dbsync sql"). [UI Build 8.35](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/455) reads each address's complete vote-delegation history from the chain and adds `history.state: never_delegated` and `history.coverage: complete`. The page shows the never-delegated state only on that value.
4. **Two additions to the vote card** (Darlington: "lets do both"). (a) The line under the DRep's name carries the period: "While delegated to Ada Lovelace · since epoch 571", or "· epochs 540 to 571" for a period that ended. (b) A link "Rationale on this DRep's Votes tab", to that DRep's Votes tab at the same action by the stable link of section 20.1, item 3; it needs [UI Build 8.32](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/452). Its accessible name includes the DRep and the action.
5. **The count** (Darlington: "agreed"). "37 governance actions · 3 DReps" when the rows and the distinct actions are equal; "37 votes on 36 governance actions · 3 DReps" when an action was voted on by two DReps the address delegated to. The pager counts votes.
6. **The side column starts level with Votes by type of action** (Darlington: "lets bring the right cards down to align with Votes by type of action card on the left"). From 1024 px the DRep filter and the count are one row across the full width; under it the main column begins with Votes by type of action and the side column with By DRep, then the treasury card, then Where this comes from. In every state the first card of the side column is level with the first card of the main column, and there is no empty band above it.
7. **Loading includes the side column** (Darlington: "the loading state should include the sidebar"). While the first request is pending: the heading and its sentence; a placeholder for the filter row; Votes by type of action, By DRep and Treasury withdrawals that passed each as a card with its title and placeholder lines, marked busy; Where this comes from as it is; three placeholder vote cards under "Loading votes…". No count and no figure is shown. This replaces "loading shows neither card" in section 16.4, item 4, for the loading state only.

### 21.2 Rules that follow, no decision needed

1. **Unavailable is not zero.** When `aggregates.byType` or `aggregates.treasury` is `null`, the card keeps its title and reads "Not available right now. This is not zero, and the list below is not affected.", with no bars, ring or figures. The list is unaffected.
2. **Counted cards.** A card for an automatic period has a hollow vote label, no DRep link, no vote date and no rationale link, and its line reads "While delegated to “Always abstain” · since epoch 571 · nobody cast this vote". By DRep lists the option first with its number of actions, marked "Current" when it is the current delegation; "Current DRep" is not shown on any DRep then. The count names the option: "37 governance actions · 2 DReps · Always abstain". The DRep filter lists DReps only, and choosing one hides the counted cards. Neither totals card is shown for an address whose current delegation is an automatic option (section 16.4, item 4, unchanged).
3. **States added.** *No delegation on record*, only for `history.state: unknown`: "No delegation on record for this address", saying the chain source could not be reached and that this is not proof it never delegated. *Period unconfirmed*, for a period with `usable: false`: a notice naming the DRep, and "Dates unconfirmed" in place of its count in By DRep. *DRep not in this record*, for a `drep` parameter that matches none of the address's periods: its own message with "Show all DReps". *Page past end*: "This page is no longer available" with "Go to the first page", which keeps the DRep filter. No silent fallback to page 1 or to all DReps.
4. **Order of tests.** Nothing loaded yet is loading or could not load, never an empty message. After a success: never delegated, then no delegation on record, then no votes counted, then the list. Stale, reference missing, period unconfirmed and totals unavailable are layers over a successful list.
5. **By DRep under a filter** keeps every DRep and marks the chosen one. The API narrows `summary` by the filter, so the page keeps the unfiltered summary.
6. **Votes by type of action** changes from one row per type to the stacked form by the width of its own card, at 600 px, not by the window: at 1024 px the main column is narrower than at 768 px.
7. **The info bubble** opens under the whole title row of the treasury card, so a title on two lines is not covered.
8. **Headings.** The tab's name is an `h2` in the markup and not drawn (the pointer of 20 November 2026 in #333); "Votes this delegation counted in" and the card titles are `h3`. This corrects section 6, which calls the visible heading an `h2`. The heading and its sentence stay during loading.
9. **Where this comes from** reads "Titles", not "Titles and rationales", since the tab shows no rationale, and gains a row "Delegation periods".
10. **Filter behaviour.** A change resets `page`, updates the count, announces it once in a polite live region and leaves focus on the select. Back restores filter and page. A retry keeps both. The canonical URL stays the bare Impact tab.

### 21.3 Tickets

- [UI Build 8.35](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/455): complete delegation history from the chain; never delegated as a fact.
- [UI Build 8.36](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/456): the two totals, from each DRep's vote at the boundary.
- [UI Build 8.37](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/457): the actions an automatic option counted in.
- [UI Build 8.38](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/458): the Impact boards redrawn and the live Penpot revision recorded. The written rules remain authoritative; section 21.5 records the completed redraw and its explicit coverage limits.
- [UI Build 8.15](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/333) builds the tab and is blocked by the first three. [UI Build 8.18](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/336) owns the new strings in five languages and [UI Build 8.19](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/337) the built journeys.

### 21.4 Evidence and limits

- [Interactive prototype](https://gitlab.2lovelaces.io/voltaire/www.1694.io/uploads/962576f6d90f6de65349bc76d182d0df/1694-333-impact-prototype.html): historical standalone HTML with synthetic data. The currently retained exact copy has 19 fixtures; fresh evidence is in section 21.5. It is not the React components and calls no API.
- [200 Chromium layout renders and 20 behaviour checks](https://gitlab.2lovelaces.io/voltaire/www.1694.io/uploads/6d5829bf5f4c796b982e5bc644deb262/1694-333-validation.json): 20 states at 320, 375, 768, 1024 and 1280 px, light and dark; no horizontal overflow, no element outside the window, no target under 24 px, the side column level with the type card wherever both exist, no runtime error. A sample of the renders was looked at, not all 200.
- Historical first design pass only: the live file was not read then, and no board was changed then. This is superseded by the live revision-2700 read and final native redraw recorded in section 21.5.
- Not run: screen reader, Safari and Firefox, production API or component parity, the five other languages. These are gates of [UI Build 8.19](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/337) and [UI Build 8.18](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/336), not passes.

### 21.5 Impact board redraw evidence (#458), 30 November 2026

Under Darlington's 30 November decisions above, the design-only redraw reads the actual source at revision **2700** and verifies final read-back **3089**. No application package or shared library master is changed. The [locked contract](458-impact-design-contract.md), [110-board inventory](evidence/458/boards.json) and [evidence index](evidence/458/index.json) are the implementation reference. The inventory includes stable native board links.

**Coverage:** all original 44 board IDs and descendant identities/references/targets are retained; 66 examples are added. Six viewport/theme examples cover each of 16 English state families, plus 11 retained language drafts, 1536 light and 1024 light/dark. The filter/count row is full-width at desktop; first main/side cards align; type rows stack below 600px card width, including 1024px. Mobile loading orders By DRep, filter placeholder, type, treasury, three vote placeholders and source. Automatic counted cards retain earlier DRep history and illustrate Always no confidence on a motion and other action types. Null totals remain separate from zero. All five missing recovery-state families are drawn.

**Rendered critique:** text-fit corrections precede the 2938 render set. The final pass separates the mobile automatic band/sidebar, restores the 1536px 48px margin, and reorders mobile loading. Actual screenshots then exposed a mobile page-past-end notice over the treasury chart and inherited inactive pagers/blank gaps in the new recovery families. The overlap is corrected at 3039; flattened pager siblings are corrected at 3051, hidden-footer/removed-card spacing at 3075, and source-card clearance at 3078. Seven wide 768 variants across both themes still inherited stacked phone rows; these now reuse the valid 704px native ready-table geometry, preserving target IDs and colour/reference attributes. Revision 3085 restores the 600px card-width contract and rerenders all 110 native boards. Final rendered critique then finds mobile unconfirmed-period headings crossing the source timestamp. Revision 3089 restores at least 20px clearance and rerenders all six period examples; the other 104 subtrees are exactly unchanged. Four durable regression tests reject notice/chart overlap, empty-state pagination in both grouped and flattened representations, stacked rows in cards at least 600px wide, and period notices crossing the source timestamp. Recovery source/footer positions are compacted without deleting original identities or targets.

**Independent evidence:** 110 native source checks against the original read pass; 57 unit tests, Ruff formatting/lint and compilation pass. All 110 native boards rendered at 3085. Final period-notice/source timestamp clearance was read back at 3089; all six period examples rerendered, and exact full-object subtree equality retains the other 104 results at 3085. The final set has 15,798 visible text blocks, zero fit/page errors and sampled native glyph checks. The retained prototype is byte-identical to the ticket download, SHA `46fdff4fa1a398f0b741ff7cfee6470be24954244f4f182dd89d64444ffa1e3d`, with fresh 152-layout and 13-journey Chromium checks. The historical section 21.4 validation has a different SHA; it is not reused as current evidence. Contrast results and representative visual-review findings are indexed with their exact methods and revisions.

**Copy and omissions:** native action titles/IDs, dates/epochs, aggregate/tally fixtures and GovTool/AdaStat external-link/source wording remain from the original native examples; the approved prototype has different synthetic data and “Read the full action”/GovTool-only wording. Native source rows retain their original order and append Delegation periods; the prototype places Delegation periods second. Approved English control/recovery/period copy agrees. Separate filtered-by-DRep, automatic-only, refresh-failed and dense/shared-action native variants remain undrawn; the general native count illustrates votes versus distinct actions. Rationale links retain a native Votes destination, not a production action locator. Prototype behavior is not proof of executed native click journeys.

**Remaining acceptance:** language examples are drafts for [#336](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/336). Application work remains [#333](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/333), production evidence [#337](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/337). Screen reader, zoom, Safari/Firefox, real-wallet/live-API, six-language approval and implementation parity are not run. Structural contrast and sampled native glyph checks are not WCAG conformance. Remote CI is not checked; no manual deployment is required or triggered. MR !720 is a verified RELATED, non-closing work-item relationship. No native Status widget exists; issue labels and other metadata are unchanged.

## 22. Timeline board redraw, 29 November 2026 (#443)

[UI Build 8.26](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/443) applies Darlington's decisions of section 17.1 and the already-written rules of section 17.2 to the Penpot source. It changes no application package, design token, shared style or main component. The initial code baseline is `release/2.0.0` at `73cecf696d5adc363ef3a662adbef37466e1f451`. The source pages were read at revision **2397**; unrelated Home and Read me writes for [#454](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/454) advanced the global counter independently. Final read-back: **2494**.

### 22.1 What is drawn

- **Counts:** every epoch counts events, not rows; a bundle contributes its membership count. Epoch 594 of the main Timeline reads **17 events**. Both automatic-option states on page `15 Profiles` use the same rule.
- **Notes:** the first note on default boards carries **Delegators only**, in the same info badge as the Notes tab. On owner boards it carries **Only you**, in the Notes warning badge. The public note has no badge. This illustrates the server-filtered response; it does not authorize showing a restricted title to other readers.
- **Source:** Timeline boards without an update time read **Chain epoch 594 · time of last update not available**, beside the source badge where it fits, below it on narrow boards. The explicit historical stale-data state keeps its recorded timestamp example.
- **Paging:** the caption reads **Showing epochs 594 to 590. Each load adds whole epochs, at least 20 events at a time.** It wraps below the button on desktop as well as on mobile. All six languages have draft equivalents. This records #443's earlier loading design; the endless-scroll amendment of section 19 and #454 supersedes the buttons, not the event-count or source rules.
- **API record limits:** fifteen additional boards combine the retirement row (**Profile · on chain**, **Retired as a DRep**, **View transaction ↗**), a twelve-member bundle (**9 joined · 3 left**, no invented net amount), **Not available** for Net voting power, and **Start of the record. The earliest activity on record is in epoch 508.** No registration epoch is inferred.
- **Unplaced votes:** the same limit boards show **3 votes have no recorded time and are not placed on this timeline. They are counted in Activity in numbers and listed on the Votes tab.** The warning uses `status.warning`; **Votes tab** is underlined in the action colour and the native interaction navigates to Votes on the same page and at the same width/theme. These three votes are absent from the epoch list, not absent from the total.

The main boards retain their IDs: [1280 light](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=96e0772b-2702-5efe-8e78-b406a6d8dc14), [1280 dark](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=adf30e99-e31c-5e03-ac36-b7b07e27da07), [768 light](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=b08fbb7a-b35d-538d-ae13-d1a3986343fa), [375 light](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=9ec5c321-e940-5ded-92b4-662293a71a13). API record limits: [1280 light](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=c1359abb-5549-5f75-938a-6f24d6748539), [1280 dark](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=19be5298-9507-5cd5-8a86-952aeb533aa9) and [375 light](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=d0ba5fac-6dfe-5c71-8ad2-2327adb74fc1).

### 22.2 Coverage and checks

The generator regenerated **14 automatic-option Timeline boards** on page 15 and **78 Timeline boards** on page 16, including 15 new limit boards. Existing board IDs, positions, root order, page flows and unrelated boards are retained. New boards are appended after the existing page. Default and state coverage retains the existing 1280 light/dark, 768, 375 and 1536 examples; new limits are drawn at 1280/375 in English, German, Swahili, Vietnamese, Japanese and Chinese, plus 768 light and English dark at 1280/375. Non-English sentences are drafts for [#336](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/336), not approved translations.

- **Native page contract:** [the retained checker](checks/timeline_boards.py) recounts **223 epoch headings** from the actual event-origin labels and bundle membership titles, including all languages and automatic options. It requires the new English examples and translated limit boards, rejects the old pagination wording in all six languages, checks frame containment and requires a native Votes target on unplaced-vote warnings. [Regression tests](checks/test_timeline_boards.py) reject the old four-row count and a large-bundle miscount, overflow, missing links and missing required examples.
- **Offline geometry and fonts:** 64,250 checks passed (containment 23,153; minimum size 23,153; non-overlap 3,120; contrast 14,824). All 14,205 visible text blocks fit using the project font files. The new warning text and audience marks clear 4.5:1 on their composited surfaces in both themes. Hidden semantic heading annotations are excluded from visible text-fit checks.
- **Read-back:** the writer checks the full input pages before any write, changes one complete Timeline board atomically at its existing layer index, then compares every expected object. Penpot's native SVG path serialization is compared as exact IEEE754 binary32 coordinates and its `touched` arrays as sets; no general geometric tolerance is used. Existing hidden `h2` annotations and the later heading audit's `h3`/`h4` layer names are preserved.
- **Native render:** 19 representative boards rendered by Penpot at revision 2494 (start and end revision checked): the 1280/768/375 defaults, light/dark main and API-limit states, owner examples, long content at 375, automatic options, and all five translated defaults at 375. All **3,355 visible text blocks** fit. The adapter waits for computed families to register, loads the actual text runs, then verifies custom glyph fonts with Chrome CDP; it does not accept a fallback-font screenshot as evidence. One initial font-readiness attempt was rejected and retaken after fixing the adapter; that event is retained in the report. Seven content crops were inspected by eye: default 1280 light, limits 1280 light and 375 dark, owner 1280 dark, long 375, Chinese 375 and Japanese 375. The other twelve renders were measured, not closely inspected; the other 73 boards have offline checks, not claimed native renders.
- **Repository checks:** `python3 -m unittest discover -s docs/specs/ui-ux/checks`, Python compilation, formatting, lint and `git diff --check`. No application package changed; application builds and suites were not rerun. Remote CI was not checked or triggered. No deployment is needed for a Penpot/spec correction.
- **Limits:** no live API, production component parity, screen reader, zoom, community language review or independent design approval is claimed. [#337](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/337) retains the built acceptance checks. The separate #454 pass must preserve this core copy while adding endless scrolling; replaying this snapshot over that later design is not safe.

### 22.3 Generator and evidence

The generator remains outside this application repository, as required by spec 03. Amendments are in `activity.py` (sample events, event counting, note marks, responsive captions and limit-state rendering) and `timeline443.py` (working copy in six languages). A selective adapter converts only the Timeline boards and reuses the live library masters with explicit content/geometry/fill overrides; it does not rebuild the library or clear a page. The source bundle includes the reproducible adapter, exact-write guards, native serialization comparison, heading-overlay preservation, render method and working notes. It requires the existing eight project font files and Pillow/fontTools to generate offline; no credential is needed for generation or audits. Guarded entry points refuse optimized Python (`-O`) before reading inputs or making RPC requests, so assertions cannot silently disappear.

- [Generator, adapter, pinned Python dependencies, font files with hashes/OFL notices, and reproducible method](https://qm.2lovelaces.io/files?file=1060c6af8829480492c4916453081fee)
- [Guarded write receipt and exact native read-back](https://qm.2lovelaces.io/files?file=1d9d29f831f642668e8033f03406ca32)
- [Nineteen font-verified native renders](https://qm.2lovelaces.io/files?file=8618b6d914464c7596a4ad89cad4e17d) and [machine-readable native fit/font report](https://qm.2lovelaces.io/files?file=62017182114146a292b728e77d454f0b)

The earlier prototype and its checks in section 17.4 remain historical evidence; this pass does not replace them with a claim of application verification.

## 23. Endless Timeline design, 30 November 2026 (#454)

Design-only extension of [#329](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/329), after the core [#443](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/443) redraw. [MR !701](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/701) retains the prototype and read-only checks. No production endpoint, paging hook or route is enabled. The [#443 documentation MR !703](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/703) landed first; its section 22 precedes this section. The three position rules below were approved by Darlington on 30 November 2026.

### 23.1 Behaviour and shared parts

- On the Timeline, an observed sentinel at either end requests older or newer whole epochs, with one request in flight per direction. There is no paging scroll listener. Neutral end lines replace the English Load older/newer buttons on page 16. Loading says “Loading older epochs…” or “Loading newer epochs…”. A failed end says “Could not load older/newer epochs. Try again”. The other end and all existing entries stay available; retry is explicit.
- An epoch heading is opaque and sticky inside its own group. The next group pushes it out; headings do not stack. The prototype reserves clearance for focused entry links below the toolbar and heading. Existing entry nodes are kept on prepend; an explicit first-visible-entry offset correction works with native scroll anchoring disabled.
- The address uses `cursor=<epoch>` alongside `category=va,d,n`, with no cursor at latest. A cursor is a plain decimal epoch; an empty, hexadecimal, exponent or padded value is an invalid address and opens latest with that explanation. It is replaced in place while reading; Back leaves the page. A shared epoch opens with that heading focused, clear of the toolbar. Native boards illustrate the actual last epoch in the #443 fixture (590); the scrolling fixture uses 594 to 570, deliberately omitting 587, so 587 demonstrates fallback to 588. Neither is a claim about the live chain.
- **Approved by Darlington, 30 November 2026:** unknown epoch opens the nearest later one with an explanation; when none is later, it opens latest with a different explanation. **Approved:** changing Show keeps the selected filters in the address but removes position and returns to latest. **Approved:** cursor opening offers Back to latest; returning there removes the redundant control, and a cursor at or after the newest epoch never shows it.
- **Pause is needed:** automatic loading otherwise keeps extending the route to the footer. Pause loading / Resume loading is before the feed. Skip to footer pauses first, then focuses the footer; pointer arrival there also pauses. Automatic loads preserve entry focus. Try again stays available while loading is paused, because it is explicit. Explicit Retry focuses the stable status line while its transient control disappears. A completed or failed load is announced once in a polite live region, counting only the events the Show filter displays. Pause loading / Resume loading is one button whose label carries the state; it is not also a pressed toggle. Nothing animates, including with reduced motion.
- The end-of-record line remains after the last epoch; null registration uses “Earliest activity on record is in epoch …”. The fixture retains at most 72 entries rather than virtualizing. Production retention/windowing and server rendering still belong to the build tickets. The fixture page adds two whole epochs (six events), not the production API’s minimum of 20 events.
- These loading/failure lines and the opaque epoch heading are the shared-part proposal for [#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273). The sign-off sheet shows the same copy, tokens, 44 px actions and reduced-motion contract. Pulse live arrival, filters, header and implementation remain #273/#451 work; no Pulse approval is claimed. Production controls must use the installed ui-sdk primitives and token utilities under AGENTS.md; the portable vanilla fixture is not a production ui-sdk implementation.

### 23.2 Native boards

The authoring baseline is #443’s verified page-16 read-back at revision **2494**. The state matrix adds 24 light boards (eight states at 1280, 768 and 375), one main dark board and one visible proposed-rules/shared-parts sheet. Existing board IDs and their source anatomy are preserved. English paging controls change on page 16 only; page 15’s automatic-option designs and other-language paging copy are not redrawn by this ticket. Native source planning, guard/read-back and font-ready rendering methods are in [the #454 contract](454-endless-timeline-contract.md).

| State | Light boards by width |
| --- | --- |
| older-loading | [1280](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=cd064ce4-bf61-5862-a75f-f6d12a9584f4) · [768](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=c503f66b-f117-52e3-ac25-3593c36365cb) · [375](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=a1282038-cea1-5494-9389-f274035930ca) |
| older-error | [1280](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=51520270-bb6e-58ae-abf1-82fd1d097acd) · [768](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=c77142e9-3abf-5e87-b9d4-412c614f0e00) · [375](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=0fab700f-6e46-50ad-8435-49f5870976a8) |
| newer-loading | [1280](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=4d214490-6161-52f9-bf96-f5d130a35eeb) · [768](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=abb853ee-59ea-56e8-8c7a-76c49501bc27) · [375](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=b1aa5a1b-02b2-5ebe-95fa-bb9874868e1b) |
| newer-error | [1280](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=4dd882c4-a3fb-52ca-b174-6957018ae559) · [768](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=a1223ace-6089-59fd-bb32-470ef0b82f40) · [375](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=6dbd28d4-c780-54a6-97ef-83b54cccc653) |
| shared | [1280](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=8e8ad5bd-3dea-56bc-b55b-666c24c2ed55) · [768](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=a7767246-9432-5661-afb5-dbc174554e6c) · [375](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=feb96ee6-e340-573b-8c1c-a5fe50014656) |
| unknown | [1280](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=7a596435-3fe8-5cf6-b3b4-1d6a65c6a257) · [768](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=61f7f69e-ee63-52a2-a00c-5decc0dfe6ea) · [375](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=63d11789-80d4-5d31-9960-dbbc65f38a1e) |
| sticky | [1280](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=4f54e957-6675-5ba1-994e-dd09b14ae2d0) · [768](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=bca1b120-ce17-5440-aae0-d424f375b93b) · [375](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=2b2ec664-0407-5e81-a27f-dae92eb90f4c) |
| start | [1280](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=13a0c339-cd28-506a-a40e-dad5a47cc553) · [768](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=a009f0b6-319a-5db2-8f57-7e5e8d141b7d) · [375](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=70975419-1cff-5d7c-a83d-837f57e502b1) |

- [Main Timeline, 1280 dark](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=77b428f3-c365-5955-ab8c-d85825e89a6a).
- [Position rules and shared parts sign-off board](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=23e473d9-0f69-5821-9503-ad6666eb606d). Updated at revision 2519 after the decision: its title reads “Approved by Darlington, 30 November 2026”, rule 3 no longer says no approval was inferred, and the #273 shared parts are marked not yet approved.
- [Home: No recent activity, 1280 light](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=15a97fa0-16ba-52f7-8381-4efef0b3d03e). The original Home boards are unchanged.
- [00 Read me change line](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=422029a0-6f6d-4a26-b4e0-e98516e356db&board-id=82c1ecb9-1507-48ff-9323-458cdc7a8ddd).

### 23.3 Evidence and limits

The retained [scrolling prototype](assets/endless-timeline-prototype.html) descends from the #329 fixture prototype, not application code. The [state manifest](assets/endless-timeline-boards.json) identifies the native objects. Read-only checks: [browser journeys](checks/endless_timeline_prototype.py), [native structure](checks/endless_timeline_design.py), [native renders and paragraph fit](checks/render_endless_timeline_design.py). [Unit tests for the paging-line check](checks/test_endless_timeline_design.py) run with `python3 -m unittest discover -s docs/specs/ui-ux/checks`. The portable HTML embeds Source Sans 3, Source Code Pro and the Noto Sans ada-sign subset; it makes no asset or API request.

**Local browser verification:** 1280, 768, 375 and 320 px, both themes. Three older loads and two newer loads through real sentinels; explicit prepend anchoring with `overflow-anchor:none`; one request per end; both errors/retries; shared reopening and heading focus; in-place history and Back leaving the page; filter reset/last-chip behaviour; sticky-boundary and focused-link clearance; pointer/keyboard footer access; no sideways scrolling or page errors. Selected rendered text roles, including alpha-composited backgrounds, meet 4.5:1; this is not a whole-page WCAG claim. Reduced-motion media is active in the browser journey checks.

**Native write/read-back:** revision **2494 to 2506**, 26 additive Timeline boards and 37 existing English board controls updated; the complete 2505 page (67,091 objects) equals the plan, allowing only exact native float32 path serialization and touched-set order. A final 30-attribute correction at 2506 was restricted to 18 new boards and exactly read back, fixing stale shared-position range copy and mobile toolbar overlap. Home and Read me were separately guarded and read back; original Home boards are preserved. All 28 native boards pass actual-font glyph checks, paragraph fit and page-error checks: ten unchanged boards at 2505, eighteen corrected boards rechecked at 2506. Representative desktop/mobile renders were visually inspected; the mobile Pause/Back to latest overlap was corrected and rechecked. The sticky state is an intentional viewport crop, not a claim that still images prove motion. On 30 November 2026 the sign-off board alone was updated to record the approval (revision 2517 to 2519; 4 objects, text content and names only, under a revision fence after an exact comparison with the 2506 read-back, then exactly read back); Penpot's renderer shows its 9 text blocks fit, with no page errors and actual Source Sans 3 glyphs. After !703 landed, its [Timeline board checker](checks/timeline_boards.py) also passes on the combined 2506 page (104 boards, 223 recounted epochs); the three sticky crops are exempt from its epoch recount and vertical containment, as they are from this section's own containment check.

**Not verified:** live API responses; server-side cursor rendering; twenty-page production retention; native Safari/Firefox scrolling; a screen reader; zoom; translations; production ui-sdk parity; production rendering or deployment. The three position rules were approved by Darlington on 30 November 2026; shared-part adoption by #273 is still not approved. Remote CI is not checked, manually triggered or watched by this design run. No application suite/build was run because application packages are unchanged. Manual app-preview/production jobs are untouched and unnecessary for this design-only MR.

**Durable artifacts:** [scrollable prototype](https://qm.2lovelaces.io/files?file=519d84fafea94144822b73fcec8b6737), [native/browser renders and check results](https://qm.2lovelaces.io/files?file=614439ba176147d2b78aecd2f9efb95a), [native authoring source, guard receipts and read-backs](https://qm.2lovelaces.io/files?file=344f41d482624c299f4f3ee6bcd3d9f8). The source bundle distinguishes the full 2505 read-back from the final 2506 snapshot composed from exact affected-board read-backs under revision fences; it is historical evidence, never permission to replay over a newer page.

## Shared activity library, 4 December 2026 (#551)

Darlington approved exclusive editing and the current main-file Home/Timeline sources on 4 December 2026. Their named activity parts are now instances of the optimized shared library, not the older optimized Home/Timeline copies. For these new parts, main-file `11 Library` is no longer canonical. Native variants preserve the existing DRep/time options and presentation differences; existing own-Timeline vote times are retained.

[The implementation contract](551-pulse-library-contract.md) records the exact source revisions, component counts, guards, native checks and remaining validation/propagation limits. [The component manifest](assets/pulse-library-components.json) lists each main and its actual use counts. No application behaviour, title typography, content or painted geometry was redesigned.

## 24. Board corrections and close-out, 5 December 2026 (#241)

A completion audit of page 16 on 5 December 2026 found six content defects on the boards. Darlington asked for them to be fixed before #241 closes. All six were corrected in `1694.io 2.0`, from revision **3347 to 3353**. 3348 was a one-board pilot, 3349 to 3351 were the main pass, 3352 localised the ada amounts (the ₳ sign sits in its own text run, so the first pass missed them), and 3353 widened the translated end lines, which had wrapped. Every edit deletes an object and adds it back with the same id at the same layer index, or replaces a control with a new object. Before the write, every affected board was checked against a snapshot taken at 3347. The pages were read back after each write. Each expected object matched, and no other object on pages 15 or 16 changed. Penpot's own renderer then drew 30 of the changed boards in headless Chromium. Every text block fits its box, the fonts are the project fonts, and the changed areas were checked against the rendered text and in a vision-model review of the images.

| Defect | Boards | Correction |
| --- | --- | --- |
| The stale boards said the record was last updated in epoch 592, while their lists showed epoch 594 | `Timeline: stale data`, `Impact: stale data`, `Votes: stale data` and the Votes #453 `checking`, `refreshFailed` and `staleRefreshFailed` boards, at every drawn size | The record is now last updated "30 hours ago, in epoch 594" (Timeline, Impact) or "8 July 2026, 18:00 UTC · epoch 594" (Votes). This is still stale under the 24-hour rule of section 10 and no longer contradicts the list |
| The no-activity board showed 26% participation, 3,310 delegators and ₳ 96.11M voting power above "No activity recorded yet" | `Timeline: no activity` (1280 light and dark, 375 light) | Header figures read ₳ 0, 0% of total, 0 delegators, 0% participation, 0 of 46 actions, with "No change" rows. The participation bar is removed. The empty state reads "Nothing since registration", because the registration entry below it is on the record |
| A design rule was drawn as page copy under "Tally unavailable" | `Votes #453: tally` (1280 light and dark, 375 light) | "Vote counts for some actions could not be loaded. A missing figure is not a zero, so no bar is drawn." |
| Translated Timeline boards and the automatic-option Timeline boards still showed the Load older or Load newer button that section 23 replaced with end lines | Translated Timeline defaults on page 16 (1280 light in de, ja, sw, vi and zh; 1280 dark in ja), and the 14 `Timeline: automatic option` boards on page 15 | The button is replaced by the end line in the board's language: "Older epochs load here." or "Newer epochs load here.", and the drafts "Ältere Epochen werden hier geladen.", "以前のエポックはここに読み込まれます。", "Epoch za awali hupakiwa hapa.", "Các epoch cũ hơn được tải tại đây." and "更早的周期在此加载。" for #336 |
| German and Vietnamese boards wrote numbers in the English format | Every `de` and `vi` board on page 16 | Amounts, counts and percentages follow the locale as in spec 04 section 15, for example ₳ 312,40 Mio., 12.481 and 3,19 % in German. Two decimals are kept on shortened amounts (spec 03). Governance action titles and DRep-written text keep their original wording |
| Votes by epoch counted votes in epochs 591 and 592, which the list shows as having no activity | Every Timeline board with that gap line | The 591 and 592 bars are removed and their values read 0 |

Coverage: Darlington closed #241 on 5 December 2026 with the coverage as drawn (1280 light and dark and 375 light, with the main states also at 768 and 375 dark). The brief section 7 gaps listed in the audit, 116 versions on the main screens and dialogs, are not drawn.

Left for [#336](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/336): the Japanese and Chinese boards still shorten amounts with M. The locale formatter the app uses gives 3.12億 and 3.12亿 for ₳ 312.40M, so either those boards follow it or the spec fixes M for every language. Swahili matches its locale already.

Not changed: the older optimized file `1694.io — 16 Activity and governance (merged)` (out of scope since #551), boards on other pages, and board names. The open checks of section 14 move to [#243](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/243), [#336](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/336), [#337](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/337), [#324](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/324) and [#334](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/334).
