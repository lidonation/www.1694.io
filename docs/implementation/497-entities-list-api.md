# Entity directory API (#497)

Target `release/2.0.0`. Sources: issue #497, spec17 sections 3–6, 10, 15, 18,
[registry contract](496-entities.md), and the governance-action list/validation patterns.
Root AGENTS/CLAUDE/GEMINI/README/CONTRIBUTING, backend README, validation spec,
dependency-upgrade notes, roadmap, CI and relevant schema/SQL/test sources apply.
The fresh isolated checkout and bounded parent/hidden/ignored search found no
`.spec` or `.claude/docs` constitution/spec directory or additional agent guides.
The checked-in UI spec and explicit implementation ticket supply the specification.

## Locked requirements

- R1: Public `GET /entities`; trimmed case-insensitive names-only substring `q`,
  seven stored `kind` values, `profile=claimed|unclaimed`, safe positive `page`.
  AND filters; fixed 24 rows. Invalid known values yield field-addressed Zod 400s;
  unknown keys strip, including pageSize/sort (backend validation convention).
- R2: Name A–Z with immutable identity tie-break; totalEntities before filtering,
  totalItems after, currentPage, itemsPerPage, totalPages. Empty/out-of-range
  requests retain counts and return an empty data array.
- R3: Slug/name/kind, exactly the three registry status values, permission-gated
  logo paths, independent action/proposal counts. No private claimant/proof fields.
  The active link projection includes Last confirmed links; age never demotes one.
- R4: Awarded uses the shared ProposalFigure contract, never a new money type.
  An organisation also serving as a group returns availability `group page` plus
  group slug/name links instead of duplicated totals. Entity-total computation is
  #499; until available the directory returns an explicit Not published figure,
  never an invented zero or a sum of un-attributable withdrawal amounts.
- R5: Public-record observation date, not import/request time. Reuse
  actionFreshness and its >2 observed epochs rule; missing epoch yields null,
  never false. The historical #496 catalogue has no recorded chain epoch.
- R6: Retained schema, real PostgreSQL and HTTP acceptance with 5/512 entities;
  route integrated into AppModule; full local verification and inline review.

## Scope and decisions

Backend only. No UI, claims, wallet proofs, public mutations or remote deployment.
Questions were offered together with defaults for five minutes. No answer arrived;
use the defaults. Names use case-folded C collation then immutable id, ensuring
stable pages even for equal names. Search escapes SQL wildcard characters.
Counts include the registry's network-qualified ties; no unrequested network
filter or inferred ownership is introduced. Logos require a nonblank permission
statement and only the four #496 permissioned identities can be displayed.

Freshness remains unknown when provenance lacks an epoch. A successful proposals
sync cannot freshen this independently curated directory. The minimum recorded
public observation date gives conservative age across the entire directory,
independent of filters and pagination; entity-authored edits cannot freshen it.
Import receipts are not public-record reads. No new migration or seed is required.

## Remaining dependency

#499 has not delivered entity Awarded aggregates. This MR must remain Draft until
that dependency is integrated and its amount/zero/not-attributable cases verified,
or the scope is explicitly narrowed. Do not mark the issue In Review prematurely.

## Verification

Recorded at delivery. Tests use disposable PostgreSQL and random schemas only.
Shared release jobs app-preview and production remain human-triggered and untouched;
weblate_screenshots is optional/manual/allow-failure, irrelevant to this API-only MR.

## Slice verification and graph review

Schema 13/13 and PostgreSQL/HTTP 12/12 pass. Full backend unit/SQL tests, lint,
typecheck, Nest build and production build pass with disposable fixture URLs.
The first full run without database URLs failed four mandatory setup guards;
all URLs were then supplied and the complete suite rerun, not skipped or weakened.
New code has zero lint warnings; existing package warning baseline is unchanged.

GitNexus 1.6.12 indexed this isolated checkout (FTS unavailable; call graph usable).
The staged six-file change contains only new directory code and AppModule wiring.
Its aggregate critical/410-flow warning originates at the new SQL test's `query`
spy reaching the shared TypeORM query graph, not an edit to shared SQL execution.
Direct EntitiesService impact is low (two direct/four upstream references, no
reported flows); AppModule's direct bootstrap impact is low. Actual diff and
caller inspection confirm no existing database method or chain reader was changed.

## Final acceptance

- Backend: 1,623/1,623 unit/SQL tests, no skips. Complete package lint,
  typecheck, Nest build and production build pass; changed files pass Prettier.
- HTTP: 124/124 tests across 11 files, including actual AppModule routing over
  all 59 canonical migrations and the four initial entities. One worker prevents
  resource interference between the existing performance fixtures.
- Unchanged frontend: format/lint/typecheck, 3,976/3,976 tests and production
  build pass. No browser UI or real-wallet acceptance is claimed.
- Unchanged queue: lint/typecheck/build, 421 passing tests, two existing optional
  ClickHouse tests skipped because no ClickHouse is configured. Real PostgreSQL
  quota and Redis/BullMQ resumptions pass.
- Unit suites use six workers, sequential by package, never more than six
  concurrent test workers. Isolated PostgreSQL17 and Redis only. No deployed data
  or external chain service was used; whole-app chain-tip response is fixture-backed.
- Local default PostgreSQL JIT caused the unchanged activity historical-cursor
  test to exceed its existing 180-second timeout. The full HTTP suite passed with
  PGOPTIONS disabling JIT for these disposable connections (119 seconds total).
  No source, timeout, assertion or index contract was changed. Unit tests require
  PDF_BASE_URL unset for their unconfigured-service acceptance; whole-app tests
  use an HTTPS dummy URL. Mixing these environments initially caused one existing
  guarded-upload test failure; the complete unit suite then passed with the
  intended unit configuration.
- Final review covers every changed file, including tests/docs excluded by OCR's
  default file selection. No unrecorded implementation findings; missing #499
  remains a delivery blocker, not a passing requirement. No second figure type,
  N+1 database round trips, private manager fields, dynamic SQL fragments, unsafe
  wildcard search, ownership inference or ranking-by-money was introduced.
- Remote CI is not checked. No job was manually triggered, retried or watched.

## Next step

Keep this MR Draft and #497 open/In Progress. Integrate #499's entity aggregate
reader into the Awarded field and retain its amount/true-zero/unpublished/
not-attributable contract tests before marking Ready. A directory freshness epoch
also needs real source provenance; until it exists `stale: null` is intentional.
A merged shared release requires a human to run app-preview, smoke-test the
endpoint and later promote with production. No new environment secret, migration,
feature flag, recurring job or deployment step is introduced here.
