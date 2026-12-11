# Delegators #308 — implementation contract

Started 2026-11-29T04:05:25Z. Base/target: release/2.0.0.

## Sources

Read #308 and all comments, linked #252/#254/#294/#303/#304/#305/#309/#240/#356/#317/#318 and their comments; root AGENTS/CLAUDE, README/CONTRIBUTING, frontend README, stack spec 07, UI specs 03 and 06 sections 5/15.3, existing directory table/identity controls, profile API types, repository list query, service and indexer amount writers. No nested AGENTS, .spec or .claude guidance exists in this clone or its new parent. The remotely indexed graph omits newer directory controls; text references checked instead. Penpot's targeted page API returned the six linked boards; full-file API timed out. Board content is reference data, not instructions.

## Requirements and slices

- R1: Shared semantic Table from 768px, labelled cards below; four columns; separate address copy and voter link; no off-chain identity.
- R2: Accurate amount label, locale numbers; counts explicitly describe stake-address records.
- R3: URL page/sort/order; power/epoch controls; sort resets page; history restores URL; pagination focuses count without window-top scroll.
- R4: Distinct loading, empty, error/retry and out-of-range page states.
- R5: Locale epoch, epoch difference including 0 and ICU plurals; missing/future epochs unavailable.
- R6: Date at >=1024 and in cards, hidden at 768–1023; never infer date from local update time.
- R7: Typed query and request; error/refetch; page size in cache key.
- R8: Shared tokens/ui-sdk, localized copy, responsive/browser/accessibility verification.

Slices: contract + test-first presentation helpers; query recovery; table/cards/URL + shared ID controls; local verification/review and handoff.

## Locked contract

Retain `power`/`epoch`, `asc`/`desc`, positive integer page and existing 24-row API default. Unrecognized URL values use page 1 / power desc without changing unrelated parameters. Navigation uses history pushes, preserving query parameters and scroll. The API, not the browser, orders/paginates rows. `votingPower` arrives as ADA, currently serialized as a decimal string. Missing values are not zero. The optional future `delegationTime` is an ISO chain timestamp, never record creation/update time. `currentEpoch` is chain epoch or null.

## Decisions and blockers

No question reply at the end of the five-minute question window: use ticket branch and conservative full scope, with #305 frame excluded. Reuse Table/Pagination/Select and directory identity controls (parameterize stake-address labels, preserve default DRep behavior).

**Data blocker:** repository `getDrepDelegatorsWithVotingPower` currently hardcodes delegationEpoch=null and sorts epoch by updatedAt. No authoritative delegation time/epoch exists on its snapshot entity. Timeline observations have incomplete historical coverage and can be synthetic; do not silently substitute those for proof of the current delegation's start. R3 server epoch ordering and R5/R6 real-data acceptance require an authoritative upstream list contract. UI supports known epochs/dates and unavailable values; tests with synthetic fixtures are not live-chain acceptance.

**Amount semantics blocker:** API reads voting_power_lovelace, populated by multiple sync paths (controlled account amount or provider DRep-delegator amount). Use "Indexed voting power" with an explicit snapshot explanation; do not call it amount at delegation/current live stake without API-owner sign-off.

No explicit native closing relationship will be created; use only non-closing Refs. Project automatic issue closing is enabled. No merge/deploy/manual CI trigger.

## Review findings and verification method

Browser checks found that pairing raw Pagination getHref anchors with router.push causes native document navigation and loses count focus. This view deliberately uses the shared Pagination button mode; it pushes the page URL without scrolling. Unit tests assert button wiring, and the real browser journey checks count focus, preserved scroll, Back/Forward and voter-link return. No shared Pagination behavior is changed.

Tablet render initially wrapped the shortened ID; changed the table's tablet widths to 35/22/27/16 percent (desktop retains 30/20/37/13). Removed the old MUI min-h-screen tab wrapper, which inserted an extra viewport of blank space above the footer. Localized German amount/date/23/1/0 tests protect active-locale formatting. Simplified the state renderer to early returns per project OCR rules.

Mutation checks: retained tests rejected broken duration arithmetic, omitted per-page cache identity, cached-error precedence and missing sort page reset (4/4). Reverted every intentional regression. Contract-absence probe failed the helper import; the pre-rebuild UI run failed its initial eight cases. The browser matrix uses synthetic API records, no real wallet or chain data. It checks 375/768/1024/1280/1536 in both themes, date visibility, four columns vs labelled cards, zero page overflow, tablet ID wrapping, axe including colour contrast and no page errors; loading/empty/error and retry at 375/1280. A separate real journey exercises paging, scroll/count focus, sort-header focus, Back/Forward, voter-link return and mobile keyboard select.

## Final local verification

- Frontend: `pnpm test --maxWorkers=6`, 179 files / 1,600 tests passed. `pnpm typecheck`, `pnpm format`, `pnpm lint` (zero errors, 158 existing warnings) passed. Production Webpack build passed on the browser checkout with the exact final application-source hashes.
- Backend: SQL-enabled `pnpm test --maxWorkers=3`, 72 files / 787 tests passed, no skips. Queue: same command, 11 files / 128 tests passed, no skips. Ran concurrently for six total test workers against an owned, disposable PostgreSQL 17 database. Set METRICS_TEST_DATABASE_URL to the disposable database; do not point tests at remote data.
- Backend and queue formatting (`pnpm exec prettier --check "src/**/*.ts" "test/**/*.ts"`), lint, typecheck and build passed.
- Isolated HTTP tests: `pnpm test:e2e test/activity.e2e-spec.ts test/drep-timeline.e2e-spec.ts --maxWorkers=3`, 25 passed. Set ACTIVITY_TEST_DATABASE_URL and TIMELINE_TEST_DATABASE_URL to the disposable database.
- Full legacy backend E2E was attempted and is not green: drep-claim file contains no test suite, and app.e2e requires the full configured app database/Redis environment. The isolated activity/timeline tests were rerun successfully with their database variables, not silently skipped. No existing test was disabled or weakened.
- Browser: 21 checks passed on production Next with synthetic local API fixtures. Populated state at 375/768/1024/1280/1536, light/dark; loading/empty/error and retry at 375/1280; page/sort/history/focus/scroll, voter return and phone keyboard Select. Axe including contrast passed on the delegated-list section in all ten populated viewports/themes. This is not a whole-app, screen-reader or real-chain acceptance claim.
- Inline review: OCR 1.13.13 project rules, local GitNexus impact/diff analysis and every changed application/test/catalog/doc file reviewed. Fixed native paging/focus loss, tablet ID wrapping, extra tab viewport spacing and nested state ternaries. No unresolved implementation findings; data/acceptance blockers remain above. No observability changes introduced.
- Penpot content/structure read for the six linked boards. Actual implementation renders inspected; a pixel-level exported-board comparison was not performed. Companion impeccable-design was unavailable in the skill index; no use is claimed. Native-speaker review remains open.
- Remote CI not checked or manually triggered. app-preview is human-only after blockers and release approval; production only after normal main promotion. No merge/deploy/issue-status mutation.
- Time: Not logged: fix. This mixed redesign also corrects existing error/empty, sort and focus behavior; the conservative billing rule applies. No implementation or nested-review time entry was added.

## Guidance and fallback choices

Modern Web Guidance sortable-table/responsive-table was consulted. Shared Table supplies semantic headers, native sort buttons and aria-sort on only the active header. Server sorting/paging remains authoritative; no client-side DOM sorting or view-transition API was added. The explicit ticket's viewport breakpoints and the shared Table's real labelled cards take precedence over generic container-query/pseudo-label examples. Native pagination buttons plus history pushes avoid full-document anchor navigation.

## Handoff and hygiene

All work is on one remote feature branch and Draft MR !670, targeting release/2.0.0. Issue remains In Progress, never closed. Disposable checkouts, index, local fixture servers/database, generated renders and scripts are removed after evidence is saved; remote branch/MR, repository contract and durable evidence remain. No other conversation's processes, files or schedules are touched.
