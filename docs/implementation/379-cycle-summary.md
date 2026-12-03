# Cycle summary cards (#379)

Started 2026-12-02T21:04:21Z. Base and target: release/2.0.0.

## Sources and decisions

Read ticket #379 and notes, linked #245/#371/#375/#376/#382/#389/#390 context,
root AGENTS/CLAUDE/README/CONTRIBUTING, frontend README, release stack decisions,
budget spec 09 and the #371/#375 implementation contracts. Legacy .claude
constitution/spec paths are absent; current docs/specs apply. Isolated checkout
has no hidden or adjacent project guidance. The graph points to the superseded
/proposals page; text/import inspection supplements its unknown impact result.

The existing directory figures have no four-card h3 shell and use a phone fold,
so consume their token vocabulary, not their layout or missing-data dashes.
Reuse FigureBySource, FigureStub, Skeleton and the #326 value formatters unchanged.
Static cards add no widget roles. Existing links/formatters supply UI SDK behavior.
#376 frame/group-card work, #380 charts, #389 translations and #390 human/native
acceptance remain separate. The #376 frame merged during verification; after rebasing onto a3e00bd2 the summary fills its named cycle-summary slot beneath the group card.
The menu's defaultCycle resolves selection independently of filtered list reads. Its fundingModel survives anonymous server parsing; cycle step labels survive that parsing too, and the open summary reuses the frame's group/cycle detail cache.
No API sample data is persisted. Source text and step labels remain as published.

## Locked contract and slices

Frontend DTO mirrors backend cycle-summary.contract.ts (existing #371 contract).
Only group and cycle enter the summary request/query key; abort on scope change.
S1: contract and request hook. S2: three four-card sets and source adapter.
S3: list integration, regression/a11y/browser checks, docs and adversarial review.

## Requirements

| ID | Contract |
| --- | --- |
| R1 | Three exclusive sets of four cards, driven by API kind |
| R2 | Group/cycle-only request; filtering never changes summary or refetches |
| R3 | Source figures, chain first, own-report difference/agreement; no-group row |
| R4 | Zero return and scoped scan; missing is a stub, failed is never stale |
| R5 | Lump-sum action date and only eligible voting bodies |
| R6 | Ordered textual bar legends with non-colour patterns |
| R7 | Four skeletons/four request-error cards; partial source errors explicit |
| R8 | Hidden h2/four h3, token layout 1/2/4 at 768/1280, both themes |
| R9 | Catalog strings, full exact ADA outside bars, group's own step/deadline |

## Upstream limitation

#371 cannot supply numeric scoped returns for some not-imported cycles (notably
Intersect 2026). Preserve its not-imported state instead of manufacturing zero.
Numeric zero is displayed when measured. This upstream evidence gate remains.

## Validation and review notes

The request validates the #371 card payload at the browser boundary. Chart series
are not consumed by this ticket. Read timestamps and nonnegative exact amounts
are checked before rendering; malformed or mismatched scope becomes a request
failure. Optional fundingModel and cycle steps are retained by the existing
server frame parser without changing the backend contract.

Use the canonical tablet (48rem) and desktop (80rem) tokens. A browser check caught
an arbitrary px breakpoint being ordered before the rem tablet rule; both now
use the project tokens. No new motion, font, design token, dependency or widget.
Bar and legend share their ordered parts and use solid, diagonal, dotted,
vertical and horizontal fills plus outlines; their text retains zero segments.
The formatter's date-only option suppresses irrelevant epoch-unavailable labels.
An available awarded amount is retained even when recipient payments are not
published. API reasons explain unimported scoped return scans without fake zero.

Design check: the current token system and retained design-spec references were
used. Live Penpot board parity and native screen-reader acceptance are not claimed.
The optional impeccable-design skill was not available. The read-only cards add
no controls; the existing shared stubs, date tooltips and frame keep UI SDK
behavior. #390 owns live Preview/wallet/human acceptance; this run uses local
Preview configuration, mocked public responses, no wallet and no chain writes.

GitLab documents Related to as a non-closing relationship. Project automatic
closing is enabled; application-settings API does not expose a custom pattern.
The MR uses only Related to and Refs, with the related-MR and closes-issues
readbacks checked before delivery; no closing keyword or native closing link.

The card query has its own cycle-summary-cards cache namespace because it validates
and projects the card fields, not chart series. Future chart consumers must not
accidentally consume a card-only projection from a full-response cache key.
The frame's detail cache is selected from the menu scope and has the same 60s
staleness policy, so filtering the list does not re-fetch cycle metadata either.
The menu scope comes from `resolveProposalScope` (frontend/src/lib/proposalScope.ts),
which mirrors the list API's resolution: an unknown group falls back to the
default group and its default cycle, ignoring the requested cycle. The server
seed's cycle detail is reused only when its scope matches that key. The frame and
the summary share one query definition, `fundingCycleQuery`
(frontend/src/hooks/useFundingCycle.ts). A failed step-label read fails only the
step card; the other three cards keep their figures.

Browser checks exercise 375/768/1280/1536px and both themes, all three sets,
unpublished, loading and error states. Axe runs each sample as the sole visible
summary landmark (the production page has one), with all rules enabled; it does
not disable landmark-unique to conceal duplicate example names. Representative
375/1280 screenshots retain source hierarchy, full amounts, bar patterns and scan
text. Visual reading of both sizes found no clipped text; live Penpot parity is
not certified. Two unrelated five-second frontend tests hit contention at six
workers and passed unchanged in a one-worker diagnosis; the complete suite is
rerun with two workers, without timeout or retry changes.

## Final local verification

- Frontend: 335 test files / 3,184 tests passed with two workers; focused current
  summary coverage also passed. Type-check, lint (0 errors, 81 existing warnings),
  format and production build passed.
- Backend: 148 files / 1,451 tests passed against disposable PostgreSQL.
- Queue: 30 files / 285 tests passed against the same disposable instance after
  backend checks. Both packages' types, lint, formatting checks and builds passed.
- Cypress: two scenarios passed, all axe rules enabled, four viewports and both
  themes. Four representative light/dark screenshots were retained for the HTML
  handoff. A separately started local server avoided the common runner's 120s
  cold-start deadline on this contended host; no test timeout was relaxed.
- Remote CI was not checked. The manual app-preview, production and optional
  allowed-failure weblate_screenshots jobs were not triggered. No merge or deploy.

## Preview response correction (3 December 2026)

Follow-up started 2026-12-03T09:17:21Z after the Preview comment on #379.
The deployed Intersect summary returns HTTP 200, but its source `readAt` values
are calendar dates (`2026-11-19`), as emitted by `cycle-summary-evidence.ts`.
The card boundary accepted only date-time strings, rejecting every card before
rendering. Accept ISO calendar dates or offset-aware ISO timestamps, preserving
the published precision; impossible dates and malformed timestamps still fail.
No API payload, UI layout, cache key, monetary validation or missing-data rule
changes. Import/caller inspection limits the production impact to
`useCycleSummary` and its summary region; the graph did not contain the parser.
The legacy `.claude/docs` constitution remains absent; current release and budget
specifications apply. No new contracts or dependencies are introduced.

The unaltered public response from
`https://preview-api.1694.io/funding-groups/intersect/cycles/2025-cardano-budget/summary`
was captured on 3 December 2026 in
`frontend/src/tests/fixtures/cycleSummary.preview-intersect.json` (JSON whitespace
only normalized). Service validation, the real list-page integration and Cypress
now consume that response instead of a timestamp-only synthetic summary.

Follow-up requirements:

| ID | Contract | Verification |
| --- | --- | --- |
| F1 | The deployed Intersect response passes the card boundary without altering source precision | `cycleSummary.test.ts`: captured response, calendar dates, leap date, timestamps and malformed-date rejection |
| F2 | All four cards show the correct live response figures, not request failures | `CycleSummaryPage.test.tsx`, `cycleSummary.cy.ts`: 39 of 194; 37 enacted, 2 not ratified, 0 in voting; ₳ 215,562,262.83 paid of ₳ 270,531,507.00 awarded; ₳ 23,063,600.00 returned in 2 transactions |
| F3 | List search/filter/pagination changes neither the summary nor its request scope | `CycleSummaryPage.test.tsx`: stable full summary and exactly one group/cycle-only request; Cypress repeats after applying search |

Before the fix, four regression cases failed: the deployed response, two valid
calendar-date cases and the real list-page render. With the boundary corrected,
all 23 focused service/page tests passed. The final focused run on pinned Node
26.13.1 passes all 41 service/page/summary tests, including both-theme axe checks.
Existing summary tests retain explicit
unavailable/error/zero behavior; those states are not replaced with sample values.
#371's genuinely absent evidence and #390's deployment acceptance remain separate.
No deployment or remote CI action is authorized by this correction.

The graph service could not inspect this sandbox worktree and did not index
`parseCycleSummary`; the sole production caller was checked by imports instead.
The schema change affects only source-date acceptance on the summary path;
its existing count, money, scope and failed-source guards remain intact.

The full-suite pass also uncovered stale assertions from before summary
integration: the server toolbar tests counted summary articles as proposal
records, and the pending-list test counted the initial summary read as a detail
refetch. Those tests now scope records to their named region, retain the four
summary placeholders, and distinguish one summary request from zero metadata
requests. All 17 tests in those two files pass in isolation. Cypress now submits
search with Enter, matching the current toolbar rather than a removed button.
Both browser scenarios pass on a warmed local server, with all axe rules, both
themes and the existing four viewport checks. The captured response renders all
four expected figures before and after applying search. No tolerance, retry or
timeout was changed. The first cold browser attempt exceeded the harness startup
deadline while loading fonts; a separately started server solved the warmup.

Final follow-up verification (Node 26.13.1, pnpm 12.21.0, frozen lockfile,
independent dependency installation): 351 frontend test files / 3,305 tests pass
with two workers. Production build, both application/Cypress type checks, full
lint (zero errors, 81 existing warnings) and full formatting pass. Cypress has
two passing scenarios and four representative screenshots. Backend and queue
code are unchanged, so their suites were not rerun for this frontend-only fix.
The initial run reused a dependency tree that changed concurrently; missing
modules invalidated that run. Its result is superseded by the isolated run.
Adversarial review covers every changed file, including the captured JSON and
test files excluded by OCR's default path filter. No remaining code findings.
Remote CI is not checked. This verification initially completed before push/MR
approval. No time entry is added because this is a fix.


Push/MR approval was granted on 3 December 2026. Before the first push, rebase
onto release `098a48c722c5dae685083dfc9d16f9ffaf2e4796` preserved the upstream
proposal-list selectors and metadata-request assertions. The correction retains
only additional summary-placeholder and captured-response assertions in those
two files. Full frontend verification is repeated after the rebase. No merge,
deployment, remote CI trigger or pipeline watch is part of this delivery.

Post-rebase verification: build, application/Cypress types, lint (0 errors,
81 existing warnings), formatting and both browser scenarios passed. The shared
computer's full run hit nine five-second timeouts and one timed owner-link read.
An unchanged isolated checkout with one worker passed 354 files / 3,302 tests;
22 catalog checks could not run because the transferred checkout initially lacked
`origin/release/2.0.0`. After restoring that reference to the verified release
commit, the complete catalog file passed all 52 tests. Across the full run and
catalog-file rerun, all 355 files / 3,324 unique tests are covered and pass.
No test source, assertion, timeout, retry or tolerance was relaxed to obtain this
result. The isolated gallery axe check passed unchanged. Remote CI is not checked.

## Review follow-up: rendering day-precision reads

Accepting calendar dates at the boundary was not enough to preserve precision:
`instant()` parsed `2026-11-19` as UTC midnight, so the summary exposed
`datetime="2026-11-19T00:00:00.000Z"`, `DateValue`'s exact accessible name read
"… at 00:00:00 UTC", and relative dates could resolve to hours. `isCalendarDate`
(`frontend/src/lib/valueFormatters.ts`) now keeps the published date in the
`datetime` attribute, drops the time style from the exact label and compares
calendar dates by UTC day ("today", "yesterday"). Timestamps are unchanged.
Covered by `valueFormatters.test.ts`, `Values.test.tsx` and the captured-response
assertion in `CycleSummaryPage.test.tsx`.
