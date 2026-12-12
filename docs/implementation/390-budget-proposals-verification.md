# Budget proposals verification #390

Refs [#390](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/390)
(UI Build 10.24). Target `release/2.0.0`, branched at `3210f3f5`.
**Incomplete acceptance.** This record says what was tested, where, with which
identity, and what was not. It is not release sign-off.

## Where and how

| Item             | Value                                                                                                                                                                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network and site | Preview, `https://preview.1694.io`, API `https://preview-api.1694.io`                                                                                                                                                                                |
| Build            | GitLab Preview deployment 15851 (job 267796) of `release/2.0.0` at `3210f3f5f84d6ad786320345cc106f1e54f35d62`, deployed 2026-12-04T11:51Z. This is the deployments API's record, not an attestation from the served page, which carries no revision. |
| Identity         | Signed out only. No wallet, session or signature, and the checks wrote nothing. The signed-out app itself sent `POST /auth/logout` during the request check (the evidence file's `apiRequests`).                                                     |
| Recorded         | 2026-12-04T12:17Z (first run 12:00Z, same results), Chrome through Cypress 16.3.0                                                                                                                                                                    |
| Raw evidence     | [`evidence/390-preview-checks.json`](evidence/390-preview-checks.json): per-check result, statuses, canonical, headings, layout, observed API requests                                                                                               |
| Local build      | Production build of the same commit with stubbed APIs: the CI browser runner (`ci/run-browser-tests.mjs`) and Vitest                                                                                                                                 |

The ticket's setup could not be met on Preview. Only Intersect has a cycle
there (Cardano Budget 2026: closed, eleven records, no voting-power snapshot).
Amaru, Cardano Builder DAO and AlphaGrowth show "No source-dated cycle is
published for this group yet." There is no open cycle, no closed cycle with a
snapshot, no poll and no imported mandate action. Every off-chain proposal,
comment list and poll tally answers 503 because the API cannot reach the
proposal service (#565). No test wallets or second DRep were provided. So the
poll, the comments, the withdrawn-response branch and the GovTool checks were
not run against a real service.

Confidential tickets #357 to #360 are not restated here. Their own checks
belong in those tickets.

## Commands

```sh
# Read-only checks of a deployed build (Preview by default; CYPRESS_BASE_URL to change)
pnpm --dir frontend test:proposals-preview --expose evidenceFile=/tmp/390.json

# The repaired browser specs on a local production build, one at a time
CYPRESS_SPEC=Proposals/groupAndCycle.cy.ts node ci/run-browser-tests.mjs
pnpm --dir frontend test:comments-browser
```

The Preview spec uses intercepts only to observe requests. A failing check
there is a finding about the deployed build, not a broken test.

## Acceptance criteria, spec 09 section 18

The ticket names twenty-two criteria from revision `e93157f4`. The spec on
`release/2.0.0` now has twenty-seven, and all are recorded. **Passed** means
checked and met. **Failed** means checked and not met, with a ticket. **Not
testable** means the setup did not allow the check. **Partly passed** means the
part that could be checked was met and the rest was not testable.

| #   | Criterion (short)                                                                                                                                                     | Result        | What was done                                                                                                                                                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Bare list shows Intersect's newest cycle and gains `group` and `cycle` without a history entry; `/proposals` redirects                                                | Passed        | Preview: `?group=intersect&cycle=cardano-budget-2026` added by replacement, Back returns to the previous page. `/proposals` in bare and six locale forms answers one 308 to the new address, then 200.                                                       |
| 2   | Group menu lists every group; choosing one changes the card, cycles, filters, steps, summary set, decision widget, row type                                           | Partly passed | Preview: four groups in the menu, each choice changes the card, name and address. Three groups have no cycle on Preview, so their summary set, steps, decision widget and rows could not be seen. Local `groupAndCycle.cy.ts`: 17 of 17.                     |
| 3   | A cycle label that is not a year works everywhere                                                                                                                     | Partly passed | Preview: "Cardano Budget 2026" works in the Cycle menu, address, card and page title. The breadcrumb carries no cycle; no badge or round label was on Preview.                                                                                               |
| 4   | Proposals menu with Off chain and On chain; footer has both plus MBOs & Groups and Cardano Entities, header has neither                                               | Partly passed | Preview at 1280 px: header menu items and footer links as specified; Proposals is `aria-current="page"`. All four destinations answer 200 in six locales. The mobile menu below 1024 px was not checked.                                                     |
| 5   | Summary card set matches the funding model and cycle state; each figure names what it counts                                                                          | Partly passed | Preview: Intersect's closed set (Reached the chain, Governance outcome, Awarded and distributed, Returned to treasury), each labelled with source and read date. The other models are not on Preview.                                                        |
| 6   | Returned to treasury is always a number; nothing unpublished shows as 0 or a dash                                                                                     | **Failed**    | Preview: Intersect 2026 reads "Not imported yet" because the API returns the figure as not imported. [#567](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/567). No 0 or dash stood in for a missing figure.                                 |
| 7   | Every chart has text figures and a table and reads in greyscale                                                                                                       | Not testable  | Preview renders no cycle figures for its one cycle. Not checked in greyscale.                                                                                                                                                                                |
| 8   | Stake pool bar on Info actions only; non-votes count as No                                                                                                            | Not testable  | The mandate action is not imported on Preview.                                                                                                                                                                                                               |
| 9   | Card status is one of the group's steps and says in words whether it is on chain                                                                                      | Passed        | Preview: "Stage 3 - Proposal Consolidation and Submission" and "On chain · …" on each card. The type and status are raw API values: [#564](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/564).                                              |
| 10  | Mandate card on list and proposal page when the cycle has one; absent with no empty card when not                                                                     | Partly passed | Preview list: present for Intersect, absent for the three groups without a cycle. The proposal page could not be opened: #563.                                                                                                                               |
| 11  | Action link count by governance action view (1694.io, GovTool, AdaStat)                                                                                               | Partly passed | Preview with the default 1694.io view: one link per card. GovTool and AdaStat were not chosen on Preview. On Preview the link leads to a mainnet action Preview cannot show: [#566](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/566).     |
| 12  | On-chain proposal page shows both ID forms, anchor and hash, every withdrawal address, tally with thresholds; nothing truncated                                       | **Failed**    | Preview: every Intersect proposal page opened from its card says "Proposal not found". The page encodes the ID twice: [#563](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/563).                                                            |
| 13  | A single Intersect proposal's returns read "Not attributable to one proposal"                                                                                         | Not testable  | Blocked by #563.                                                                                                                                                                                                                                             |
| 14  | No response card, review dialog or responses by DRep under a group without a DRep poll                                                                                | Passed        | Preview: none of the three non-poll groups' pages contains a poll control or "Responses by DRep". Local `decisionWidget.cy.ts`: proposals 206 to 208 have no bar and no responses list, 10 of 10.                                                            |
| 15  | Stored final tally on a closed cycle with a snapshot; no share or bar without one; stale warning only by flag or chain comparison                                     | Partly passed | Preview: the closed cycle without a snapshot shows no poll share, no bar and no stale warning. No cycle with a snapshot on Preview; local `decisionWidget.cy.ts` covers "Closed · final result" and "Closed · result pending".                               |
| 16  | Non-DRep cannot reach the review dialog and is told why from the server; nothing published before Publish; change and withdraw only while open; no "final" while open | Not testable  | No wallets and the proposal service is down (#565). Local `pollResponse.cy.ts` with a stubbed API: 12 of 12, covering the server's refusal text, a single write on Publish, change, withdraw and respond again.                                              |
| 17  | Comment rules: session, identity before the button, one reply level, no counter, 50,000 limit, h4 to h6, no remote image, "Add an image" stores 1694.io uploads       | Not testable  | Proposal service down (#565). Local `comments.cy.ts` on the built page with a stubbed API: 5 of 5, covering everything except "Add an image" (unit tests in `ProposalComments.test.tsx`).                                                                    |
| 18  | Twelve cards a page; 1, 2, 3 columns at 375, 768, 1280; 3 beside a 304 px rail at 1536                                                                                | Partly passed | Preview: 1, 1, 2, 3, 3 columns at 320, 375, 768, 1280, 1536 px; 304 px rail at 1536. Eleven records, so a full page of twelve was not seen.                                                                                                                  |
| 19  | Every control reachable in order; menus and dialogs trap and return focus; filter groups named                                                                        | Partly passed | Preview: the Group menu opens with ArrowDown and returns focus on Escape; each filter rail group is a fieldset with a legend. No full keyboard pass. Dialog focus trap and return are covered locally in `pollResponse.cy.ts`.                               |
| 20  | Contrast floor in both themes for text, controls and chart marks                                                                                                      | Partly passed | Preview: axe with `color-contrast` on the list `main`, light and dark: no violations. No charts on Preview.                                                                                                                                                  |
| 21  | One h1 a page; nothing deeper than h3; dialog title is an h2                                                                                                          | Partly passed | Preview: list for all four groups and both placeholders pass. The proposal page is blocked (#563); locally it has one h1 and user Markdown starts at h4. Raw HTML also holds the route's loading fallback h1 ("Loading page…"), as on other routes.          |
| 22  | Poll shares come from the API's tally; no browser call sums voting power                                                                                              | Partly passed | Preview, signed out: every API request recorded, none sums voting power or carries a DRep ID. No signed-in DRep session was possible.                                                                                                                        |
| 23  | A cycle cannot be stored without start and end dates                                                                                                                  | Partly passed | `funding-groups.spec.ts` run here, 7 of 7: validation refuses every unset date and names the cycle and field. The database-level checks in `funding-groups.sql.spec.ts` need a disposable database and were not run. Not checked against Preview's database. |
| 24  | "No figure from the group" where a group reports none; "No figure in the research" nowhere                                                                            | Passed        | Preview: "No figure from the group" on Intersect's cards; the old wording on no page.                                                                                                                                                                        |
| 25  | Related organisation link on the group card; Amaru reads "A project of: PRAGMA"; `?group=pragma` is unknown                                                           | Passed        | Preview: link to `https://pragma.io/`, the maintainer committee named, `?group=pragma` named as unknown and replaced by Intersect.                                                                                                                           |
| 26  | Withdrawn response follows GovTool: absent where removed, "Withdrawn" and uncounted where returned                                                                    | Not testable  | Proposal service down (#565), no wallets. Which branch the deployed GovTool takes is **not recorded**. Locally, `decisionWidget.cy.ts` shows a returned withdrawn row as "Withdrawn".                                                                        |
| 27  | No visitor string contains "the research"; the Cardano Builder DAO award line                                                                                         | **Failed**    | Preview list text passes. 101 record notes say "by the researcher" and the on-chain proposal page prints them: [#568](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/568). Cardano Builder DAO has no cycle on Preview.                      |

## The rest of the ticket

| Item                                                                             | Result                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Old `/proposals` addresses from the live sitemap                                 | The live `/sitemap.xml` answers the text `/en/sitemap.xml`, which answers 404, so it lists no proposal. Three live proposals (12, 10, 13) stood in for bookmarks. Each redirects once (308) on Preview, then answers 503 because of #565.                                                                                  |
| Back, reload and a shared link after each change                                 | Local `groupAndCycle.cy.ts` (group, cycle, reload, Back, Forward, shared address) and `cycle-list.cy.ts` (search, page) pass. On Preview only the default scope's Back was checked; filters, sort and paging were not.                                                                                                     |
| `proposal_filters` and `proposal_sort` in local storage                          | Preview: neither key after search, group change and Back.                                                                                                                                                                                                                                                                  |
| Logos at four widths, both themes, high density                                  | Preview: the group card rendered at 320 to 1536 px in light and at 1280 px in both themes under axe. The logo images were not inspected by eye and no high-density screen was used.                                                                                                                                        |
| Figures compared with the group record and the chain                             | Not done. The one Preview cycle's figures are mostly "Not imported yet".                                                                                                                                                                                                                                                   |
| Figures by source on Cardano Builder DAO                                         | Not testable: no cycle on Preview.                                                                                                                                                                                                                                                                                         |
| VoiceOver with Safari, NVDA with Firefox; headings lists                         | Not run. Automated heading and axe checks are not screen-reader output.                                                                                                                                                                                                                                                    |
| 200% zoom, right-to-left                                                         | Not run. 320 px was checked (no sideways scroll). No supported locale is right to left.                                                                                                                                                                                                                                    |
| Unknown cycle and dropped-filter notices                                         | Preview: the unknown group notice. Local: both notices in `groupAndCycle.cy.ts` and `cycle-list.cy.ts`.                                                                                                                                                                                                                    |
| Stablecoin contract, AdaStat chosen, rendered Markdown comment, "Add an image"   | Not on Preview. The Markdown comment is checked locally on the built page.                                                                                                                                                                                                                                                 |
| SEO: canonical and query policy, raw HTML, crawlable pages                       | Preview raw HTML: canonical `https://www.1694.io/en/cardano-governance-proposals?group=intersect&cycle=cardano-budget-2026`, page title with group and cycle, eleven proposal titles server rendered. Preview sends `X-Robots-Tag: noindex`, as Preview should. One page only, so no pager links. Mainnet was not checked. |
| GovTool change, delete, 50,000 characters, Markdown and uploads (with Intersect) | Not done. No one outside Lido Nation was contacted.                                                                                                                                                                                                                                                                        |

## Browser specs and axe

- `Proposals/*.cy.ts` and `ProposalDetail/*.cy.ts` pass on a local production
  build through the CI runner: 78 tests across nine specs. Before this work,
  on the same build, `groupAndCycle` (0 of 17), `comments` (0 of 2),
  `decisionWidget` (0 of 10), `proposalDetailHonestError` (1 of 12) and
  `cycle-list` (6 of 7) failed. The frame fixture is now served by the CI
  archive only while `groupAndCycle` asks for it; the detail specs stub the
  signed-out eligibility read; `comments` uses the built page instead of a
  development-only gallery; `cycle-list` expects the current failure text.
- axe runs on every Phase 10 component in Vitest. Only `color-contrast` is
  off there, as everywhere in the shared helper, because jsdom has no layout;
  contrast is checked in the browser. In the browser, `heading-order` is off
  for the comment region only, because spec 09 section 15.3 lets user Markdown
  start at h4 under the Comments h2.

## Defects found

Each is its own ticket that points back here. None was fixed in this work.

- [#563](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/563): on-chain proposal page says "Proposal not found" (ID encoded twice).
- [#564](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/564): card shows raw action type and status.
- [#565](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/565): Preview proposal service answers 503.
- [#566](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/566): mainnet action links on Preview.
- [#567](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/567): returned to treasury is not a number for Intersect 2026.
- [#568](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/568): "by the researcher" in record notes.

## What is still needed for acceptance

1. Fix #563 and #565, then re-run `test:proposals-preview`.
2. Preview data for the ticket's setup: an open Intersect cycle with at least
   thirteen proposals with polls, a closed cycle with a snapshot and one
   without, and a cycle for each other group.
3. Four identities with real Preview wallets (signed out, holder, two DReps)
   for the poll and comment journeys, the withdrawn-response branch with its
   request log, and the GovTool sign-in ending mid-flow.
4. VoiceOver with Safari and NVDA with Firefox on the list, a proposal and a
   placeholder, with headings lists, plus 200% zoom.
5. The GovTool questions of spec section 16.3, asked by a person at Lido Nation.
