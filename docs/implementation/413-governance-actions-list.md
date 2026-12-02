# Governance actions list (#413)

Started 2026-12-02T08:18:00Z. Target `release/2.0.0`.

## Requirements and slices

- R1: New `GET /governance-actions`, validated `q`, type, status, sort, page, pageSize; default ten, cap 100. Legacy `/proposals` unchanged.
- R2: Title, CIP-129 ID and transaction hash substring search, combined with seven public type mappings and five status filters.
- R3: Derive lifecycle once, with enacted > ratified > explicit expired > dropped > elapsed expiration > voting, matching the page. Same filtered set for rows and total.
- R4: Stable newest/oldest submission order, voting-first ending order, treasury-first descending withdrawal order, null values last.
- R5: Row identity/title/type/status/status epoch/date, voting expiry epoch/date, submission epoch/date, exact treasury total; curated group/cycle/mandate only.
- R6: Retained successful `proposals-sync:all` completion timestamp/epoch, observed chain epoch and stale boundary (> two epochs).
- R7: Database-backed and HTTP acceptance, legacy regression, full affected-package checks and inline review.

Slices: contract/validation (R1); SQL list and HTTP (R2–R6); integration/review/documentation (R7).

## Sources and decisions

Read ticket and all comments, #412 storage, #369 curated groups, #289 freshness and related #414/#416–418 contracts; root README/AGENTS/CLAUDE, backend README, validation spec, roadmap, UI spec 14 and current lifecycle implementation, CI and existing SQL/validation patterns. Fresh isolated checkout includes hidden files; `.spec`, `.claude/docs` constitution/template/specs and nested agent guides are absent. Existing merged UI spec 14 plus this ticket provide the implementation spec. No unrelated workspace scanned.

Backend only; no page/detail/votes API. #412 and #369 are merged. No per-status counts. Use `pageSize`, matching newer proposal-votes API. Unknown keys strip, invalid known values reject. Guard unsafe page offsets. Search is literal case-insensitive substring (escape SQL wildcard characters), not fuzzy. Considered trigram indexing: defer additional DDL until realistic search plans/volume justify it; no invented latency target.

Dates use stored provider epoch boundaries: end of expiry epoch for voting and for an elapsed expiry with no stored expired epoch (it takes effect when voting ends), start of the selected stored terminal epoch, exact stored block time for submission. Never extrapolate future epoch dates. Title only accepts a JSON string or CIP `@value` string and is null on failed anchor reads. Stored amount is serialized as an exact lovelace string for treasury only.

Group/cycle lookup uses curated tx-hash#index, not CIP id or title; nulls for no mapping or ambiguous multiple mappings, never an arbitrary first match. Current catalogue has no duplicates. Mandate is the cycle's `mandateActionId` equality.

Use the existing observed-epoch cache via a public no-estimate reader; unknown chain epoch remains null. Without a current epoch, retain explicit terminal facts and use the legacy non-terminal voting fallback. `stale` is null if completion/chain provenance is missing or inconsistent (future completion epoch), never a fabricated fresh flag. No successful completion is inferred from row updated_at or backfill scope.

Question window: target named by ticket; backend scope, route naming and unknown provenance defaults presented in chat; no contrary answer before five minutes. GitNexus getCurrentEpoch impact LOW (one indexed direct timeline caller, four total); current source also has list/delegator callers. No epoch algorithm or existing caller semantics changed. Remote index cannot observe this isolated checkout; direct diff review remains necessary.

## Slice verification

Contract first: new validation tests failed on the missing schema, then passed (13). SQL/HTTP tests failed on missing controller/service, then passed (10 database-backed cases). Observed-epoch regression cases add 6 tests. All new code passes typecheck, changed-file formatting and ESLint without new warnings. Backend Nest build passes. Initial full suite without SQL URLs exposed setup requirements; after configuring the isolated PostgreSQL 17 cluster, only the two existing claim-signature tests fail (fresh CIP30 proof and valid-message claim). Those failures were observed before the implementation and remain unchanged. Eight unrelated DB suites need their own environment variables, addressed in final verification.

No self-wakeup, remote deployment or remote CI trigger/watch. The existing proposal controller/service were not changed; existing validation tests still cover `GET /proposals?query=` and missing query behavior.

## Inline review

OCR 1.13.13 selected the complete feature diff; all 14 files, including its default-excluded test files, were reviewed against repository rules and simplicity/security/conformity/reuse/performance/safety. No existing OpenTelemetry/Prometheus code instrumentation was found in the backend. One performance improvement removed `p.*` so materialized filtering carries only list facts, not full governance descriptions and other unused columns. A caller search confirms only the new service uses this SQL builder; the remote graph has no entry for the new symbol. Security regressions retain tests for mismatch/error anchors, malformed title JSON, literal wildcard search and SQL-like input. Every SQL operation is bound, the only interpolated sort/type clauses are static, curated lookups are limited to the requested page, and one statement provides a consistent count/page/freshness snapshot. No remaining implementation findings on the final diff; existing acceptance blockers remain below.

## Final verification and rollout

Rebased before first push from `7c263c23` onto `release/2.0.0` `219640f4`. The intervening #474 merge fixes both claim-signature baselines and the TypeORM/empty-file e2e harness issues noted above. They are superseded, not remaining blockers.

- Backend: 1,353/1,353 unit/SQL tests, no skips; 93/93 whole-app e2e tests, no skips. New acceptance is 13 query cases, 10 SQL/HTTP cases, 6 observed-epoch cases, plus one actual AppModule route/legacy regression over all 51 existing migrations.
- Backend typecheck, complete lint, changed-source formatting, Nest build and production build pass. New files have zero lint warnings; existing warning-level baseline remains unchanged.
- Unchanged queue: typecheck/lint/build and all 279 SQL-enabled tests pass.
- Unchanged frontend: typecheck/lint, all 2,808 tests and production build pass. No browser UI or live-wallet acceptance is claimed for this backend-only change.
- At most six test workers total: three plus three while suites overlapped, six for final backend/e2e after other suites completed. PostgreSQL 17 and Redis are local/disposable, with all unit fixture URLs set. Whole-app DB is separately migrated; no production/Preview data is touched.
- Existing TypeORM CLI self-initializes and collides with CLI initialization. For this isolated check, a standalone DataSource loaded the same canonical migrations with `migrationsTransactionMode: each`, ran all 51, and closed. No migration source was altered.
- Whole-app e2e supplies disposable JWT/session-encryption keys and loopback service URLs (HTTPS for the GovTool base). The new test loads AppModule and the chain provider through `createRequire` to match TypeORM's require-based entity globs, avoiding duplicate Vite entity identities. Only the chain tip is fixture-backed; AppModule routing, SQL and legacy search are real. Cleanup deletes only that test's random proposal.
- Inline final review: no remaining implementation finding. Remote CI is not checked; no pipeline/job was manually triggered, retried or watched. No live chain service or deployment is claimed.

After human review/merge run the existing manual `app-preview` with website deployment enabled, and smoke-test list/filter/search/freshness against the deployed indexed database. Apply existing #412 facts and #369 funding migrations before the application reads their tables. `production` is a separate manual promotion on main; `weblate_screenshots` is optional/manual/allow-failure, not required for this backend-only change. No new ops secret, backfill, migration or recurring job in this MR.

Native branch-only issue association is not claimed. Project auto-close is enabled, the server's pattern is not exposed by the project API, and host/public help pages returned 403. Use a non-closing Refs reference, then verify the exact #413 related-issue readback and empty MR closing-issues response. Never use an issue-created branch workflow or closing keyword.

## Review fixes (lido-pr-fix)

- An elapsed expiry with no stored `expired_epoch` now dates at the end of its expiration epoch, never before the voting deadline the list showed earlier.
- Metadata titles are extracted only to match a search (per-action `EXISTS`) and for the returned page, so unfiltered pages do not read every metadata document.
- The list has its own `GovernanceActionsModule` registered in `AppModule`; `ProposalsModule` is unchanged from the release branch.
- Search escaping reuses `escapeLikePattern`; the public type enum derives from the stored-type map.
