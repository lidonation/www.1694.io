# Cardano request limits: where they are enforced

## Current model: the private gateway owns provider limits

The backend and queue read chain data only through the network's private Koios
gateway (`CARDANO_API_URL`, pinned by the chart to
`http://koios-gateway-<network>-koios-gateway.koios-gateway.svc.cluster.local/api/v0`).
The gateway enforces provider limits immediately before Koios/Blockfrost HTTP
egress and is monitored on its Grafana dashboard. Only the gateway knows whether
it answered from db-sync/cache or dispatched upstream, so the application does
not count, cap or persist gateway requests.

- `RequestBudget` (`backend/src/blockfrost/request-budget.ts`, kept identical in
  `queue-backend/`; parity is tested) only applies the explicit kill switches and
  classifies gateway failures.
- A provider refusal defers the current operation/job, respecting Retry-After;
  it does not open an app-wide circuit against unrelated reads and is not
  written to the database. 402 defers for at least 24 hours, 429 for at least
  60 seconds, 401/403/418 for at least one hour, transient failures one minute.
- Queue chunk limits, checkpoints, GET retry bounds, single-send submissions,
  history concurrency/hourly caps and gateway overload protection remain.

### Kill switches

Set these non-secret values identically in the backend and queue env files
(`ci/check-cardano-settings.sh` enforces this before deploy):

| Configuration | Meaning |
| --- | --- |
| `CARDANO_DAILY_LIMIT` | `0` (the default) defers every chain request with reason `configuration`. Any positive value up to 80,000 enables requests; it is **not** counted. |
| `CARDANO_BATCH_DAILY_LIMIT` | `0` (the default) defers background (batch) requests; must be <= `CARDANO_DAILY_LIMIT`. Positive values are not counted. |
| `CARDANO_QUOTA_PRIMARY_SCOPE` | Label carried by deferrals (default `shared`). |

`CARDANO_QUOTA_ACCOUNTING` and `CARDANO_QUOTA_RESET_UTC_HOUR` are no longer read
and can be removed from the env files.

## History: application accounting (removed)

Until December 2026 the application could also count every gateway call in the
`cardano_request_budget` table (`CARDANO_QUOTA_ACCOUNTING=application`), with a
per-day total/batch cap and a shared cooldown row per scope. Preview switched to
`gateway-egress` first. Mainnet still counted, and on 2026-12-14 it reached
`CARDANO_DAILY_LIMIT=50000` and refused every chain read ("Cardano request
deferred: budget") until midnight UTC, although the gateway itself had headroom.
The switch was then removed and every environment behaves like the former
`gateway-egress` mode. The `cardano_request_budget` table is left in place,
unused; dropping it is a separate migration.

The original problem the accounting addressed: a 402 was not an HTTP retry loop.
Governance caught the failed delegator fetch and continued to the next DRep; its
transport tried fallback for each failure except 404. Stake, proposal, DRep-vote
and timeline workers also swallowed provider failures. Some jobs reported success
after truncated work. DRep detail failures could write null/default fields over
good data. Those failure-handling fixes remain; only the counting was removed.

## Mechanics and data safety

BullMQ retains the same job on intentional deferral; normal failed-attempt limits are
not consumed. PostgreSQL stores unfinished runs, pinned target lists, successful GET
responses and completed entity markers. New scheduled/manual occurrences adopt an
unfinished run of the same queue/syncOnly scope and its original options. Old completed
continuations cannot start it over. Re-triggering the same scope recovers durable state
if its Redis job is lost; do not manually delete unfinished run rows.

A transaction-scoped advisory lock serializes bulk writers and works behind PgBouncer
transaction pooling. Data writes and staging/checkpoint changes use that same session
and commit together at intentional deferral. Chunks allow at most 50 new physical
attempts, or yield after 30 seconds when checked at the next dispatch (at least one
attempt may progress per chunk). These limits exclude cached replay and free external
metadata gateways; network calls remain bounded by timeouts. Unexpected failures roll
back the current chunk; earlier committed chunks remain. Requests from a rolled-back
chunk may need repeating later. Completed runs purge response staging.

Delegator deletion requires a complete successful fetch within a same-day run. Across
UTC days, reconciliation is **upsert-only**, with no synthetic undelegation events for
missing entries. A later complete same-day pass performs removals. Offset pagination
of mutable live delegations cannot provide an atomic chain snapshot; upstream snapshot
support is not claimed. Ascending history traversal and durable page/target staging
prevent continuation from drifting through freshly re-sorted target lists. DRep metadata
404s preserve existing fields. Stake continuations revalidate freshness/epoch and discard
old-epoch staging; they never label cached prior-epoch values as the new epoch.

Transaction submissions are admitted once and dispatched once: no HTTP retry, redirect
or fallback. A transport/5xx result returns `SUBMISSION_OUTCOME_UNKNOWN`; reconcile the
deterministic transaction hash before a human/client retries it. No live transaction was
submitted during verification.

## Local verification commands

```sh
(cd queue-backend && pnpm test --maxWorkers=6 && pnpm build)
(cd backend && pnpm test --maxWorkers=6 && pnpm exec tsc --project tsconfig.prod.json --noEmit)
# Dedicated temporary local Postgres and Redis only:
(cd queue-backend && QUOTA_TEST_DB_URL=postgres://postgres@127.0.0.1:55439/postgres pnpm exec ts-node test/quota.integration.ts)
(cd queue-backend && QUOTA_TEST_REDIS_PORT=56439 pnpm exec ts-node test/quota-bullmq.integration.ts)
```

Integration tests create/drop only a uniquely named schema and uniquely named BullMQ
queue in those dedicated test services. No real provider HTTP requests or transactions
are required.
