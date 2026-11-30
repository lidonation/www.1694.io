# Independent Timeline figures (#448)

## Delivery and API

Target: `release/2.0.0`. Specification: [locked requirements](../specs/448-independent-timeline-figures.md).
The private `GET /dreps/:voterId/activity` no longer runs or returns the figures
aggregate. Counts, range, whole-epoch paging, source coverage and session visibility
are preserved. Its additive `figuresRevision` is an opaque `generation:counter`
token, not a date or a completeness assertion. A missing figures marker is null
and does not make the list unavailable; it forces a retained public figure value
to revalidate and show its isolated source failure.

Public `GET /dreps/:voterId/activity/figures` returns the dependency-free
`TimelineFiguresResponse` in `backend/src/common/drep-timeline.contract.ts`:
`summary`, `network`, `canonicalDrepId`, `sourceRevision`, `sourceUpdatedAt`,
`epoch`, `coverage:'unknown'`. It reads no notes, cookies or reader parameters.
The summary reuses `TIMELINE_FIGURES_SQL` unchanged. Automatic options omit votes.
Canonical key/script credential identity comes from CSL; both modern and legacy
spellings are included even if only one spelling is indexed. Key and script
credentials with the same 28-byte hash do not share a figures cache entry.

The figures route uses `Cache-Control: public, no-cache`: stored HTTP responses
must revalidate. It is not a CDN max-age lease. The list retains `private,no-store`
and `Vary: Cookie`. The frontend public request sends no credentials, propagates
AbortSignal and uses its own TanStack query. Both requests start on the first
render, independently; list state never enables the figures request. Filters,
pages and session generation do not enter its public key. A newer source token
or observed chain epoch refreshes it once; a failed figures request is retried only
from its card. Identity changes continue to clear/isolate/cancel private entries.

The minimal `TimelineFiguresLayout` integration preserves the legacy list while
#329/#330 build its full redraw. Its side column is absent for first load, whole
list error, no activity and no matching entries; those states do not wait for
figures. Reading this timeline is independently operable. A 30rem minimum body
reserves the compact figures area at 375/1280px, including the failure state.
#329 owns final chart/layout fidelity; the delivered numbers are textual, not a
claim that its full chart redraw is complete. Native Enter/Space reached beta.10's
trigger without toggling in the browser harness; the controlled ui-sdk disclosure
prevents the native default before toggling, with retained keyboard regressions.

## Source truth and cache

Migration `1796013000000-TimelineFiguresRevision.ts` adds one source revision row
and statement-level triggers on `proposal_votes`, `drep_timeline_event`, `dreps`
and `sync_state`. INSERT/UPDATE/DELETE/TRUNCATE increment the revision in the same
transaction as the mutation. A failed transaction rolls back both. Committed chain
rollback repair is an ordinary delete/update and gets a new revision. Recreating
the migration gets a different generation, so old revision numbers cannot collide.
Notes, note edits and note visibility never invalidate or contribute to figures.
The sync-state trigger is intentionally conservative: unrelated marker writes can
cause a cache miss but never a stale successful reuse.

The process cache is scoped by DataSource, network, canonical identity, current
epoch, revision token and explicit unknown coverage. At most 256 retained entries
and 8 distinct pending computations are admitted; identical misses coalesce.
Saturation returns 503 instead of evicting pending work and duplicating it. Failed,
timed-out or source-raced work is removed, never replaced with a successful zero.
The cache is per process, not distributed across replicas. Each request checks the
source revision; a repeatable-read transaction rechecks it before aggregating. One
bounded retry handles a concurrent revision change. No extra provider calls are
introduced per entry or aggregate; the service uses the existing cached chain tip.

`sourceUpdatedAt` is the recorded time aggregate inputs were mutated, not HTTP
request time, browser refetch time, newest chain event time, or a successful complete
index. It can be null after migration. The panel explicitly marks coverage unknown
and says list/figures can reflect different revisions. A list stale banner must not
be used to date the figures. The list's own update/coverage fields are unchanged.

### Policy from measurements

- Retain a computed entry for 60 seconds, capped at 256. Repeated aggregate probes
  cost up to 20ms p95 in the large baseline; warm revision-checked HTTP reads cost
  about 5ms at concurrency 1. A one-minute retention window covers successive loads
  while promptly retiring inactive entries. This TTL controls resource retention,
  not source freshness: every request reads the revision and mutations invalidate
  immediately. Cached response payloads are below 1KiB in these fixtures, so the
  retained JSON budget is below 256KiB, excluding Map/Promise overhead.
- A 1,000ms transaction-local SQL statement timeout is more than 50 times the
  baseline large aggregate probe p95 and more than four times the measured cold
  figures HTTP p95. A real PostgreSQL lock test verifies timeout rollback and retry.
- No precomputation: the hot aggregate is cheap enough to compute on a coalesced
  miss, while precomputation would require another ingestion lifecycle. Eight
  pending computations are twice the measured concurrency 4; with PostgreSQL's
  default 10-connection application pool this leaves room for list work. Verify
  actual pool sizing before rollout. Small custom pools share queueing, as the
  deliberately conservative one-connection benchmark demonstrates.

The global revision row serializes source-writing transactions. It requires no
backfill or table scan and triggers once per statement, not per event, but writer
contention under production ingestion still needs measurement before sign-off.

## Measurement method and evidence

Run date: 30 November 2026. Node 26.13.1, pnpm 12.21.0, PostgreSQL 17, local isolated
schema and one pooled connection. Small: 12 votes and 40 delegation events. Large:
1,338 votes and 12,000 delegation events, spread across 60 epochs. Votes have no
proposal/tally history in this fixture; production governance enrichment and real
network/provider latency are not represented. Note visibility has separate HTTP
coverage. No production or staging data was used or modified.

The minimal Nest HTTP harness calls the actual list/figures loaders, exercising
HTTP serialization over loopback. It is not the full deployment stack. Twenty
rounds per fixture/concurrency: 20 samples at concurrency 1 and 80 at concurrency 4.
Each round forces a new source revision, starts list and cold figures together,
then measures warm figures. The current list loader at release `a67c32ea` is the baseline. The concurrent
#444 merge was integrated with a merge commit, without rewriting published history;
its atomic stake-change entries/coverage are retained. Both HTTP measurements and
plans below were rerun against that same release baseline, superseding the earlier
exploratory figures. Baseline figures are a raw aggregate HTTP
probe, not a public endpoint that existed before this change. The original list
still computes that same aggregate internally. Thus baseline figures counts include
both the list's aggregate and the probe, explicitly not a normal old browser flow.

Raw plans and measurements: [baseline HTTP](evidence/448-http-baseline.json),
[new HTTP](evidence/448-http-after.json), [375px browser](evidence/448-browser-375.json),
[1280px browser](evidence/448-browser-1280.json). Each database evidence file retains
`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON)` for record counts, page entries and figures.
`cold` means an application figures-cache miss, not a flushed PostgreSQL disk cache.

| Fixture / concurrency | Baseline list p50 / p95 | New list p50 / p95 | New cold figures p50 / p95 | New warm figures p50 / p95 |
| --------------------- | ----------------------- | ------------------ | -------------------------- | -------------------------- |
| Small / 1             | 56.5 / 67.3ms           | 36.4 / 48.8ms      | 27.3 / 40.0ms              | 2.7 / 4.7ms                |
| Small / 4             | 182.4 / 214.7ms         | 158.9 / 208.7ms    | 47.3 / 85.4ms              | 6.6 / 8.2ms                |
| Large / 1             | 219.6 / 240.8ms         | 221.5 / 249.0ms    | 179.3 / 206.5ms            | 3.3 / 4.6ms                |
| Large / 4             | 866.9 / 958.3ms         | 641.9 / 810.4ms    | 152.6 / 228.7ms            | 5.7 / 9.7ms                |

The large cold list p95 at concurrency 1 regressed by about 3.4% in this run;
separation is not a claim that every request is faster. Repeatable-read bookkeeping
and a shared one-connection queue cost more on a cold miss. At concurrency 4 the
large list p95 improved about 15.4%; warm large figures p95 fell from the raw-probe
19.2ms to 4.6ms at concurrency 1. No significance or production improvement is claimed.

New physical SQL counts per 20-round group (including transaction statements and
forced-revision updates): small 240 / 540, large 280 / 700 at concurrency 1 / 4.
Each group performs exactly 20 aggregates despite 40 / 160 figures requests,
with zero additional provider calls after the one pre-sample chain-tip warmup.
The direct list path runs zero figures aggregates. Warm figures use one metadata
SQL read; cold figures use one aggregate plus bounded snapshot/transaction work.
The durable benchmark asserts coalescing and the provider ceiling, not an unagreed
wall-clock latency threshold.

Browser: Cypress 16.3.0, Electron Chromium 150, one tab/concurrency 1, Next development
server over loopback, unlimited bandwidth, no CPU throttle. The fixture injects
80ms list and 250ms figures response delay. Eleven navigations per width: first
navigation plus ten browser-cache-warm samples. A MutationObserver and two animation
frames record when content can appear; these are harness callback observations,
not production Web Vitals. Headless/frame scheduling is quantized near one second,
so the near-identical list/figures frame times are not evidence of a waterfall.
The held-promise test, not that timing delta, proves independent delivery.

| Width  | First-navigation list / figures | Warm list p50 / p95 | Warm figures p50 / p95 |
| ------ | ------------------------------- | ------------------- | ---------------------- |
| 375px  | 3494.9 / 3495.0ms               | 3756.0 / 4751.9ms   | 3772.3 / 4764.8ms      |
| 1280px | 7490.1 / 7490.1ms               | 4628.8 / 4746.3ms   | 4684.0 / 4746.3ms      |

At both widths the list rendered and paginated while figures remained unresolved;
changing filters did not request figures again. The card height changed by less
than 1px when figures settled, and there was no horizontal overflow. A failure
left entries/tabs/Reading usable; retry requested figures only. Enter and Space
were exercised with actual browser key events.

### Proposed budgets, NOT agreed

The following are baseline-derived review proposals for the same isolated harness,
not production SLOs and not acceptance approval:

- Large list p95: <=277ms at concurrency 1 (baseline 240.8ms plus 15% tolerance),
  <=959ms at concurrency 4 (no regression against the 958.3ms baseline rounded up).
- Large warm figures p95: <=9.6ms / <=31.9ms at concurrency 1 / 4, half of the
  baseline raw-probe warm p95 (19.2 / 63.9ms). Small warm figures should not exceed
  their baseline 7.2 / 14.9ms.
- Cold large figures p95: <=287ms at concurrency 1, from baseline list plus aggregate
  cost with roughly 10% headroom. Keep actual SQL work below the 1,000ms timeout.
  These are the same formulas reapplied after integrating #444, not adjusted to
  represent production sign-off.
- Exactly one aggregate per source-key miss group, none in list loads, one metadata
  read for warm figures; no per-entry provider calls. Card settle-height delta <1px
  at 375/1280px under the tested content.

Observed values meet these proposals in this fixture, but no human has agreed them.
No production browser budget is proposed from a development/headless run. Approved
production-like data, foreground production-build browser runs, production pool and
writer contention measurements, and budget agreement remain R7 sign-off blockers.
This MR must remain Draft until those are resolved; no completeness backfill is
required to finish this performance work.

## Reproduce and invalidate

Use a dedicated disposable PostgreSQL database. The fixture creates and removes a
random schema and uses a one-connection pool; it refuses a missing database URL.

```sh
cd backend
TIMELINE_TEST_DATABASE_URL="$ISOLATED_DATABASE_URL" \
TIMELINE_BENCH_OUTPUT="$EVIDENCE_OUTPUT" \
pnpm exec vitest run --config test/vitest-e2e.config.mts test/timeline-performance.e2e-spec.ts --maxWorkers=1
```

Run the actual controller/privacy/cache/timeout/migration regressions:

```sh
cd backend
TIMELINE_TEST_DATABASE_URL="$ISOLATED_DATABASE_URL" \
pnpm exec vitest run --config test/vitest-e2e.config.mts test/drep-timeline.e2e-spec.ts --maxWorkers=1
```

```sh
cd frontend
DEV_BROWSER_PATH=/en/dev/timeline-figures \
DEV_BROWSER_SPEC=cypress/dev/timeline-figures.cy.ts pnpm test:feedback-browser
```

Browser results are generated under `frontend/cypress/results/`; retain measured
artifacts in Files or the evidence folder, then remove generated scratch results
and screenshots. The dev route is excluded from production by `page.dev.tsx`.

Rollout (human only): apply the migration before code serving the revised list,
verify the revision triggers exist and source writes increment the token, and verify
pool capacity and ingestion contention. Run the existing manual `app-preview` or
`production` jobs only under the release owner's ordinary rollout procedure; neither
was triggered here. No new secret, env var, provider job or precompute service exists.
After an out-of-band DB restore/replacement, or disabled-trigger maintenance, restart
API processes to discard old in-memory revisions; never manually lower the revision
counter. Reverting this migration requires reverting the dependent application code
first. A generation change is not a license to serve a restored DB without cache
restart. Perform a figures-only failure/retry and private-note/session smoke check.

## Verification and unresolved scope

Final local suites: backend 918 tests, frontend 2,102 tests and queue 223 tests.
The isolated HTTP/performance set has 77 passing tests; two unrelated full-stack
E2E failures remain below. Five browser checks pass.

All package format/lint/type/build checks passed. Backend and frontend have inherited
lint warnings; new production/cache/benchmark files introduce no lint errors or
warnings. The full backend E2E run has two inherited failures: the commented-out
`drep-claim.e2e-spec.ts` has no suite, and `app.e2e-spec.ts` cannot initialize its
full app dependencies (web_db/Redis) and times out. Both reproduce at the untouched
baseline; no test was disabled, skipped, weakened or removed.

Remote CI is not checked, manually triggered, retried or watched. No merge/deployment,
issue close or completeness claim is authorized. Integration with #329's final
charts/Reading layout is coordinated through the public hook/panel contract; that
redraw remains its own MR, not an unrecorded dependency for the independent API.

## Final inline review

OCR 1.13.13 delegation rules and the complete target-to-feature diff were reviewed
inline, including the default-excluded tests and fixture SQL. Thirty paths were
covered: 26 source/test/docs files reviewed, four generated measurement JSON files
validated by their producing harness and metadata rather than line-by-line. No
remaining code findings. Fixed during the review: typed credential/legacy alias
isolation, revision generation and epoch-boundary refresh, unavailable-marker
isolation, distinct pending-work bounds, native disclosure keys, and exact net
lovelace-to-ADA conversion via the existing `lovelaceAdaValue` formatter. Positive,
negative and unavailable net values have retained regressions; the browser checks
2,000,000,000 lovelace as +2,000 ADA, not two billion ADA.

GitLab's issue-to-related-MR and MR-to-related-issues APIs both verified project 13,
issue 448 and MR 707. The MR's closes-issues API returned an empty list. The issue
remains open and unchanged. No automatic closing keyword is used. Remote CI remains
not checked. All publication is to the one task branch/MR only.

Time not logged: fix. The ticket corrects existing Timeline latency coupling and
recomputation behavior; the implementation workflow's conservative fix billing rule
applies despite the retained `feat/` branch prefix. No issue or MR time entry was
created by this run.

## Follow-up review: paging source observations

The client now keeps the most recently received list page's source marker separate
from the first page's display and pagination metadata. Historical page order is
not request order: loading older entries can observe a newer revision, a new
revision generation or a new chain epoch. A client-only increasing response sequence
selects that response; it is never returned by the API or displayed as source
freshness. Unchanged source markers still reuse figures. The hook regression
covers a generation reset during older paging; the browser regression exercises
the actual layout wiring and figures-only refresh after a revision change.


## Owner-directed merge integration — 30 November 2026

At Darlington's explicit request, resolve the release conflict, push and merge
without waiting for CI or running local tests. Preserve the release branch's
responsive Timeline, public initial-page seeding, session isolation, entry fields
and removed legacy renderer. Carry the later-page figures observation marker into
the new TimelineFeed side column; seeded public pages start at observation zero.
Earlier performance acceptance limitations remain recorded above; this merge
instruction is not a claim that those measurements or budgets were approved.
