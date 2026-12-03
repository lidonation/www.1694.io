# Pulse API extension (#548)

## Sources and scope

Started 3 December 2026 at 13:47:09 UTC. Source: work item #548, linked #273/#262/#449/#451 and their discussions, approved spec 12, MR !819, the existing activity API spec and #449 implementation record. Repository context: README, AGENTS, CLAUDE, CONTRIBUTING, CI definitions, activity/timeline/search code and their PostgreSQL fixtures. The historical `.claude/docs` constitution/template and `.spec` directory are absent from this checkout; current tracked release specs and the explicit ticket govern. No other applicable adjacent instructions were present in this fresh isolated checkout.

Base/target: `release/2.0.0`, as required. No extra exclusions were received in the question window. API only; no Pulse frontend, translation, deployment or indexer changes. New response fields remain optional for existing clients. Group members page by UTC day rather than embedding an unbounded day's records. Canonical kind values match the approved browser address (`va`, `d`, `n`); action types reuse the shared backend enum. Unknown browser URL state remains the frontend's normalization responsibility; the API rejects invalid kinds/types.

## Requirements and traceability

| ID | Requirement | Retained evidence | Commit |
| --- | --- | --- | --- |
| R1 | Four filters on page/head, including combinations and DRep-scoped groups | `activity.schemas.spec.ts`; activity HTTP filter and exhaustive filtered-walk tests | `8402777e`, `0532fcea` |
| R2 | Scoped normalized cursors, anchor/head separation and first-page cache isolation | Schema scope tests; activity HTTP cursor/cache and grouped-head tests | `8402777e`, `0532fcea` |
| R3 | Whole-epoch counts/dates, including head arrivals and group-only updates | Whole-epoch, current-head and closed-cache/backfill tests in `activity.e2e-spec.ts` | `0532fcea` |
| R4 | Epoch on every newly served item; boundary-day group uses earliest member | Mixed-event, whole-epoch and boundary-day HTTP tests | `0532fcea` |
| R5 | Distinct DRep count, exact total and bounded member list | Filter/group summary and 207-member cursor-walk/scope tests | `0532fcea` |
| R6 | Reuse suggestions where possible, with action-name gap filled | Existing DRep name/ID search; title/ID/hash and injection-shaped input in `proposal-record.sql.spec.ts` | `1dc06bec` |
| R7 | Keep old clients valid and preserve indexed page budgets at 7/100 | Legacy response schemas; 176 matching/absent filtered paging plans, original thresholds retained | `8402777e`, `0532fcea` |
| R8 | Update API spec and approved design handoff | `site-wide-activity.md`, spec 12 section 9 and changelog; manual contract review against tests | Documentation commit |

## Read costs and rollout

The page/head query keeps its original source-window budget: fewer than 4,000 vote/event/note row visits at seven rows, scaled by limit/7 at 100. Type-filtered windows probe each matching action's index, avoiding a history scan when no action has that type. DRep-filtered note windows probe each matching internal DRep's note/time index; scalar canonical-identity checks keep the unfiltered note window bounded rather than allowing a history-wide semi-join/sort. All 176 retained raw/grouped first/older/newer/anchored plan cases pass, including absent filters.

Epoch counts are explicitly separate: at most one extra batched query per uncached response, bounded to represented epochs and their delegation UTC days. A cold exact count costs the matching epoch's volume, not the page limit; no claim is made that a dense epoch's cold count fits the page-window cap. Closed summaries cache for 60 seconds, at most 256 entries. Current totals are uncached on head requests; first-page responses retain their existing 15-second cache. Closed-epoch backfill can take 60 seconds plus first-page caching to appear. The new cache test proves batching, isolation from response mutation and TTL refresh.

The existing concurrent activity-index script adds five indexes (eight total): vote DRep/time and action/time, delegation DRep/time and epoch/time, plus public-note DRep/time. An operator must rerun it before rollout and verify every activity index is valid. Its rollback removes all eight. No migration, backfill, new environment variable or remote operation is introduced by this feature.

## Verification

Node 26.13.1 and pnpm 12.21.0; frozen lockfiles. Disposable PostgreSQL 17, TEMP fixtures/random schemas and one disposable whole-app database; no shared or remote data modified. Tests use up to six workers; full application E2E runs serially to share its migrated fixture database safely. For whole-app E2E, provide local database/Redis settings and disposable `JWT_SECRET` and `GOVTOOL_SESSION_ENCRYPTION_KEY`; these are existing application requirements, not new feature settings. Missing-key attempts were setup failures, not treated as application regressions.

Backend format, lint, types, unit/SQL tests, full E2E and build are run on the integrated tree. Frontend format, lint, both type-checks, 3,485 tests and the production build (148 pages) pass, with no frontend source change. Queue format/lint/types/build and its SQL-enabled suite are checked as well. Inherited lint warnings outside changed files remain; changed files have no errors or warnings. Final totals: backend 1,495 unit/SQL tests and 112 E2E tests; frontend 3,485 tests; queue 285 tests. All pass. The expanded 176-plan fixture includes 20,000 historical rows of each source, including notes, and keeps the original row-visit ceiling while extending it to notes. PostgreSQL JIT compilation can dominate these synthetic cold plans; no production latency guarantee is inferred. Remote CI is not checked, not manually triggered and not watched.

Inline adversarial review uses OCR 1.13.13 delegation rules only, covers every changed file (including default-excluded tests/docs), and launches no model review job. GitNexus's remote index cannot resolve the newer activity symbols or inspect this isolated checkout; its empty diff is not accepted as safety evidence. Manual caller searches limit activity changes to the site-wide routes and public feed consumers; the action search/detail methods resolve LOW risk with their respective controllers as their sole direct caller. No shared timeline query helper is modified.

Manual deployment jobs remain untouched: `app-preview`, `production`, and optional allow-failure `weblate_screenshots` (not needed for this API-only change). Indexer jobs are unrelated pipeline-triggered deployments. No merge or issue closure is authorized. Time is logged once on #548; the MR supplies the final breakdown.
