# Independent Timeline figures (#448)

Provenance: work item #448 (including its six system comments), linked #321,
#329 and #330 and their comments; current release Timeline contract, UI spec 07,
release stack spec 07, AGENTS/CLAUDE/CONTRIBUTING/README and CI. The referenced
`.claude/docs` constitution/spec template are absent in this checkout and parent;
the current ticket is the controlling feature specification. No adjacent project
guidance was found. Started 2026-11-30T04:12:21Z.

## Requirements / test contract

- R1: `/activity` never computes or awaits the figures aggregate. Keep reader-visible
  counts, whole-epoch pagination, range and coverage. Hold figures open while list
  renders and paginates; both requests start independently.
- R2: `GET /dreps/:voterId/activity/figures` is separately typed and public,
  reader/filter/cursor independent and never reads notes. Preserve existing SQL.
- R3: Cache by datasource/network/canonical credential/current epoch/source revision.
  Bound memory and lifetime, coalesce misses, reject saturation, evict failures.
  Transactional source mutations (including deletes/TRUNCATE/rollback repair) bump
  revision. Ordinary transaction rollback must not invalidate committed facts.
- R4: Source mutation time is immutable across cache reuse/refetch; coverage remains
  explicitly unknown, not a claim of complete indexing. List and figures own their
  freshness; do not use one stale banner to date both.
- R5: List stays private/no-store and cancellable/session-generation isolated.
  Filter/paging do not refetch unchanged public figures; aliases reuse server cache.
  No new per-entry provider calls.
- R6: Retain heading; compact reserved loading/error/result area. Exact failure copy
  and figures-only retry. No side column during initial/empty/no-match/list-error
  states. Preserve existing entries and provide independent reading guidance.
- R7: Reproducible small/large DB+browser measurements: cold/warm, first list,
  figures p50/p95, concurrency, query/provider counts, hot EXPLAIN ANALYZE and mobile/
  desktop stability. Propose baseline-derived budgets; human agreement is a sign-off
  gate, not inferred from successful local tests.
- R8: Update API types, implementation/cache invalidation and measurement runbook.

## Locked delivery contract

List removes `summary`, adds `figuresRevision` (opaque generation:counter string,
or null when the figure-source marker is unavailable). Figures
returns `{summary, network, canonicalDrepId, sourceRevision, sourceUpdatedAt,
epoch, coverage:'unknown'}`. Source update means a mutation of the aggregate's
inputs, never HTTP delivery time or a complete-chain success time. Numeric figures
remain recorded evidence, not proof of historical completeness.

Client starts list and figures together. It may invalidate figures when a newer
list revision appears, never merely because cursor/filter/session changes. Figure
errors are not cached as zeros. Public HTTP uses revalidation (`public,no-cache`),
so browser cache cannot bypass revision checks. Source restore/replacement requires
process-cache restart. No production/staging changes, historical backfill, merge
or manual pipeline execution.

## Slices

1. Lock contract; record baseline and tests.
2. Revision migration, bounded cache and independent public API (Postgres/HTTP tests).
3. Independent client query and minimal figures panel (hook/UI/browser regressions).
4. Re-run measurements/full checks, adversarial review, one MR and handoff.
