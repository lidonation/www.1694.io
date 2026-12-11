# MBOs & Groups verification #537

Refs [#537](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/537)
(UI Build 14.13). Target `release/2.0.0`, branched at `f0b2a5c2`.
**Incomplete acceptance.** This record says what was tested, where, with which
identity, and what was not. It is not a statement of WCAG 2.2 AA conformance:
the whole standard was not tested, and no screen reader was run.

## Where and how

| Item             | Value                                                                                                                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network and site | Preview, `https://preview.1694.io`, API `https://preview-api.1694.io`                                                                                                                                    |
| Build            | GitLab Preview deployment 16127 of `release/2.0.0` at `f0b2a5c2e421d5dcec454c96442cb334ae20f00b`, deployed 2026-12-06T15:42Z. This is the deployments API's record; the served page carries no revision. |
| Identity         | Signed out. No wallet or session, and the checks wrote nothing. Intercepts are not used; every response is the deployed one.                                                                             |
| Recorded         | 2026-12-06, final run 17:43Z (earlier runs, same findings), Electron 150 through Cypress 16.3.0. No Chrome, Firefox or Safari was available on the test computer.                                        |
| Raw evidence     | [`evidence/537-preview-checks.json`](evidence/537-preview-checks.json): every journey step, live regions, heading checks, reflow widths, axe results, figures and Koios reads                            |
| Design evidence  | [`render-review-r3394.json`](../specs/ui-ux/evidence/362/completion/render-review-r3394.json): the seven boards rendered and measured                                                                    |

## Commands

```sh
# Read-only checks of a deployed build (Preview by default; set CYPRESS_BASE_URL
# and CYPRESS_BACKEND_URL together to check another environment)
pnpm --dir frontend test:mbo-groups-preview --expose evidenceFile=/tmp/537.json
```

A failing check is a finding about the deployed build, not a broken test. The
final run has 31 passing and 4 failing checks; the four failures are the two
defects below.

Inputs: **mouse** is a click at 1280 px. **Keyboard** reaches every control by
Tab alone from the top of the page, then opens links with Enter, buttons with
Space, and selects with Space, arrow keys and Enter. (Cypress sends Enter
without the character a native button needs, on any page, so Space stands in
for buttons.) **375 px** is a click at 375 × 812. Back is the browser's Back.
"Focus" is the element that had focus once the destination settled.

## The five journeys (spec 15 section 8)

| Journey                                                                | Mouse         | Keyboard      | 375 px        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ------------- | ------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Footer → directory → MBO filter → PRAGMA → Amaru → budget records   | Passed        | Passed        | Passed        | Start `/en`. Footer "MBOs & Groups" → `/en/cardano-mbos-groups`, focus stays on the footer link. Kind → Member-based organisations → `?kind=mbo`, "2 entries", focus stays on the Kind select. PRAGMA → focus on its `h1`. "Related project: Amaru" → focus on the Amaru `h1`. "View budget records" → `/en/cardano-governance-proposals?group=amaru`, "No source-dated cycle is published for this group yet." (Amaru has no published cycle), focus on `body`.                                                                                                                                                                         |
| 2. Search "Amaru" → detail → PRAGMA → Back keeps the query             | Passed        | Passed        | Passed        | Typing gives `?q=Amaru`, "1 entry", focus stays in the search field. Amaru → `h1`. "A project of: PRAGMA" → `h1`. Back → Amaru, focus on its `h1`. Back → `/en/cardano-mbos-groups?q=Amaru` with "Amaru" in the field, focus on `body`.                                                                                                                                                                                                                                                                                                                                                                                                  |
| 3. Intersect → cycle → exact budget URL → mandate in each view         | Passed        | Passed        | Passed        | Cycle → 2025 Cardano Budget gives `?cycle=2025-cardano-budget`, focus stays on the Cycle select. "View budget records" is exactly `/en/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget` and opens it with that cycle chosen. The mandate's "View the action" opens `/en/cardano-governance-actions/gov_action1u9x73…`. With GovTool and with AdaStat chosen, the card adds a `preview.gov.tools` and a `preview.adastat.net` link beside the 1694.io one. Those point at the mainnet Budget Info Action on Preview's tools, the known [#566](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/566). |
| 4. DAO and AlphaGrowth → source discrepancy or coverage → source link  | **Failed**    | **Failed**    | **Failed**    | Both pages show the own-work coverage note and a source link ("Member Portal on www.clarity.vote", "Cardano PRIME on alphagrowth.io"; new tab, `noopener`, reached by Tab). Neither invents a payout or an application claim. Cardano Builder DAO shows neither of the two figures it reports ("11.1 M ADA across 34 proposals", "29 projects, 18 funded"), though the API holds them: [#624](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/624). AlphaGrowth reports none, so its coverage note ends its journey; the check reads each group's reported figures from the API.                                          |
| 5. Empty search → Reset; failed read → Retry; invalid slug → directory | Partly passed | Partly passed | Partly passed | "zz-no-such-group" → "0 entries", no results list. Reset filters → bare address, empty field, "5 entries", focus moves to the search field. `/en/cardano-mbos-groups/not-a-group` answers the site's not-found page with one `h1`; "All MBOs & Groups" → the directory. **Retry was not run**: a read-only check cannot make Preview's API fail. The local `mboRoutes.cy.ts` recovery spec (#534) covers it.                                                                                                                                                                                                                             |

Focus after a route change: detail pages put focus on their `h1`, as spec 15
section 8 asks. The directory, the budget records page and the not-found page
leave it on `body` or, after the footer link, on that link. Spec 15 asks only
detail navigation to move focus, so this is recorded, not filed.

## Reflow, zoom and long values

| Check               | Result | Evidence                                                                                                                                                                                         |
| ------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 320 px              | Passed | Directory, empty search, all five group pages and Intersect 2025: page width equals the window (312 px of content) and no element in `main` passes the right edge.                               |
| 200% zoom           | Passed | Same eight pages at 640 CSS px, the layout width of a 1280 px window at 200%. Browser zoom itself was not driven; the layout width stands in for it.                                             |
| Long addresses wrap | Passed | At 320 px the mandate's action ID shows as `gov_action1a95na44kgedj…raqq7g4d2u` with a copy button and stays inside the page. Source links wrap. The full ID is in the link and the copy button. |

## What assistive technology is given

VoiceOver and NVDA were **not run**: the test computer is Linux, with neither
macOS nor Windows. What was checked is what the browser hands a screen reader.

| Check                                                  | Result     | Evidence                                                                                                                                                                                   |
| ------------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| One `h1` in every state                                | Passed     | Directory, filtered, empty, five group pages, Intersect 2025, not found, and the streamed loading page: one `h1` each.                                                                     |
| Outline no deeper than h3                              | **Failed** | Intersect's Cycle summary cards are `h4` under the `h3` "Cycle summary": [#623](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/623). Every other state passes.             |
| Result count announced once                            | Passed     | One polite `role="status"` live region carries the count ("5 entries"). Typing "Am" changed it once, to "1 entry"; focus stayed in the field. The header's count is not live.              |
| Menus and disclosures expose their state               | Passed     | Kind, Funding role and Cycle selects: `aria-expanded` false → true → false; Escape closes and returns focus to the trigger. "Sources for Intersect": `aria-expanded` false → true → false. |
| axe (WCAG 2.0, 2.1, 2.2 A and AA rules, with contrast) | Passed     | No violation in any of the ten states, light and dark. axe is not a screen-reader test.                                                                                                    |

### For a person with VoiceOver and NVDA

Safari with VoiceOver and Firefox with NVDA, on Preview, signed out:

1. Directory: open the headings list. Expect one `h1` "MBOs & Groups", `h2`s
   "Directory filters" and "Results", one `h3` per group.
2. Type "Amaru" in Search names. Expect "1 entry" spoken once, after typing
   stops, and focus to stay in the field.
3. Open Kind and Funding role. Expect "collapsed"/"expanded", the options
   read, Escape back to the select.
4. Open a group. Expect its name read as the page heading.
5. Intersect: open the headings list; expect nothing deeper than `h3` once
   #623 is fixed. Open Cycle and "Sources for Intersect"; expect the state read.
6. Record the screen reader, browser and version, and what was spoken.

## Figures: group page, budget records and source

| Group                                   | Group page against budget records                                                                                     | Against the source                                                                                                                                                                                                                                                               |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intersect, Cardano Budget 2026          | Passed: the four cards match (11 reached the chain; 10 enacted, 1 not ratified, 0 in voting; ₳ 36,724,179.00 awarded) | Passed: Koios `proposal_list` for `b3d452bf…`, read on the day: 11 actions, 10 enacted, 1 expired, 36,724,179 ada withdrawn by the enacted ten. Paid and returned read "Not imported yet" on both pages.                                                                         |
| Intersect, 2025 Cardano Budget          | Passed: the four cards match (39; 37 / 2 / 0; ₳ 215,562,262.83 paid of ₳ 270,531,507.00; ₳ 23,063,600.00 returned)    | Passed: Koios, the three 2025 transactions: 39 actions, 37 enacted, 2 expired, 270,531,507 ada; the two returns are treasury donations of 21,000,000 and 2,063,600 ada. **Paid was not re-read**: its source is the treasury contracts dashboard, whose API was not established. |
| Amaru, Cardano Builder DAO, AlphaGrowth | Passed: no figure on either page; both say the group has no published cycle                                           | Not comparable: the dates are not confirmed, so neither page publishes a cycle. The records for these cycles exist in the API's data but are not shown.                                                                                                                          |

The directory card for Intersect shows the same Cardano Budget 2026 award as
its page (seen while preparing the checks; the spec does not assert it).

## No sample record is reachable

Passed. The API directory lists exactly five groups (Intersect, PRAGMA, Amaru,
Cardano Builder DAO, AlphaGrowth) and contains no `DEMO-`. `txpipe`, `tx-pipe`
and `demo` answer 404 from the API; `/en/cardano-mbos-groups/txpipe` and
`/en/cardano-mbos-groups/demo-award-01` answer 404. Searching "TxPipe" gives 0
entries. No `DEMO-AWARD`, `DEMO-ZERO` or `DEMO-PROPOSAL` text is on the
directory, the five group pages, Intersect 2025, or the four groups' budget
records. The budget records Group menu lists the four funded groups only.
TxPipe appears on Intersect's budget records as the vendor of real, sourced
2026 treasury withdrawals; that is not the design's sample recipient.

## Design debt: the seven r2244 boards

The seven boards spec 15 section 10 left uncaptured were rendered from the
source file `567e025f` at revision **3394** with Penpot's own render page
(`render.html`, the exporter's renderer), read-only: every write request was
blocked and none was attempted.

| Board                                                | Corrected nodes | Inside their box |
| ---------------------------------------------------- | --------------- | ---------------- |
| cardano-builder-dao — 375 — light — zh               | 11              | 11               |
| cardano-builder-dao — 375 — light — de               | 10              | 10               |
| cardano-builder-dao — 375 — light — vi               | 10              | 10               |
| directory / all funding roles — 375 — light — ja     | 1               | 1                |
| award attribution / sample ledger — 375 — light — ja | 1               | 1                |
| intersect — 375 — light — de                         | 1               | 1                |
| intersect — 375 — light — vi                         | 1               | 1                |

All 35 corrected texts read back from the API as the r2244 repair wrote them, and
all 35 lie inside their boxes: the laid-out lines, measured in the rendered
page, stay within each text shape's box with 1 px tolerance. Fonts settled
as designed (Noto Sans/Serif SC and JP, Source Sans 3, Source Serif 4, Source
Code Pro, Noto Sans); no Times New Roman fallback. **0 text nodes outside
their box, so nothing was changed in Penpot.**

Across all 543 text nodes of the seven boards, 16 others have a font line box
1 to 2 px above the top of their box (headings and badges with a tight line
height). A pixel check of the rendered boards finds no ink in those rows, so
no glyph leaves its box. They are recorded, not changed. Spec 15's status line
and section 10 now say so.

This is the export renderer, not the WASM viewer the earlier 47 boards were
read in, and not a font-fidelity pass in the editor.

## Defects found

Each is its own ticket that points back here. None was fixed in this work.

- [#623](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/623): the group page cycle summary uses `h4` headings.
- [#624](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/624): group pages don't show the group's reported figures or their discrepancy.

## What is still needed for acceptance

1. VoiceOver with Safari and NVDA with Firefox, by a person, with the script
   above.
2. Fix #623 and #624, then re-run `test:mbo-groups-preview`.
3. Retry after a failed directory or figure read on a deployed build, which
   needs a way to make the API fail on purpose.
4. Cycles with confirmed dates for Amaru, Cardano Builder DAO and AlphaGrowth,
   so their figures can be compared.
5. Browser zoom itself, and Chrome, Firefox and Safari rather than Electron.
