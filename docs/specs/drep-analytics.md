# DRep epoch analytics (#478)

Backend implementation of [Analytics, section 6](ui-ux/11-analytics.md#6-dreps-tab-analyticsdreps) and the [directory figures](ui-ux/05-drep-discovery.md#31-governance-figures). The chart and table UI is #482.

## Contract

- **R1 — Period and coverage.** `GET /analytics/dreps?from=N&to=N` returns one inclusive period; the default is up to 73 epochs ending at the current chain epoch. A future `to` is clamped; malformed epochs, reversed periods and periods longer than 4,096 epochs are rejected. Each series has a source, status, earliest and latest recorded epoch (independent of the requested period), and last successful observation time where known. A gap is not zero. An unavailable source does not discard the other series.
- **R2 — Stake and concentration.** Return the three voting power buckets and total as exact lovelace strings. Concentration ranks the active individual DReps with the directory's definition (the gateway's distribution summary computes it); the automatic options do not enter the ranking. Prefer complete exact-epoch distributions over legacy stake observations. Do not carry the latest power back through missing epochs.
- **R3 — DRep counts.** Serve registered counts from epoch data and start recording the directory's active and registered counts on successful same-epoch governance syncs. Preserve the directory's count predicates. Do not infer historical activity from the present registry.
- **R4 — Delegating addresses.** Count distinct `stake_address` values, including the directory's indexed automatic options. Record only after a full reconciliation, not during a partial or upsert-only run. Retain one row per observed epoch.
- **R5 — Turnout.** Serve one point per closed action and the directory's trailing six-epoch mean for each epoch in the period. Load five extra epochs for the opening windows. A closed action with a known positive denominator and no DRep votes is zero; missing vote weight or denominator is unknown. In the latest six epochs retain and label the directory's current-stake fallback; do not use today's stake for older actions.

`complete` means the read succeeded and the requested covered portion has no known gaps. `partial` means some values are unknown or use a source without a completeness guarantee. `unavailable` denotes a failed source read. A successful read can still return no points, for example when a period predates the record. Coverage times describe data capture/sync, not request time.

## Population snapshot fallback

The DReps tab prefers the complete current directory snapshot at
`GET /analytics/dreps/population`. On a 503, it requests
`GET /analytics/dreps/population/indexed`, independent of the selected chart
period. The fallback checks the gateway's indexed tip epoch and previous epoch
and returns the newest available distribution summary's epoch and two counts.
The registered count is from certificates at epoch start; the active count
covers only the voting-power distribution, not every active directory entry.
The UI labels both explicitly, shows no unsupported figures, and retries the
full snapshot on refresh. If both indexed summaries are missing, return 503
rather than report zero or use another network.

## Data and rollout

- Activity is not backfilled from [`drep_distr.active_until`](https://github.com/IntersectMBO/cardano-db-sync/blob/c49b7268a2f33ed0eb2e3341ad8fa15005fddfad/doc/schema.md#drep_distr): it describes records in the distribution, not the entire registered population, and the directory also uses retirement state. A historical delegator rebuild would need the ordered vote-delegation and deregistration certificates, including automatic options and changes to the same credential. The current table cannot prove that history. Both series start with observed epochs; no live db-sync query runs for this endpoint.
- The existing full governance sync captures counts once per epoch when the provider reports the same fresh epoch before and after the sync. A multi-day upsert-only run cannot record delegating addresses. This is the first successful observation, not a reconstruction of the exact boundary slot. The write runs in its own savepoint: if it fails, the worker logs a warning and the governance sync still commits. Apply the backend migration before running the upgraded worker, or no counts are recorded until it is applied.
- A complete DRep distribution must match the deployment network, expected row count and expected stake total, and contain both automatic options. Legacy stake can be partial. While the current epoch is open, the endpoint takes the directory's live counts once an epoch observation exists and uses the live voting power only when its represented rows are tagged with that epoch. Closed epochs use the retained snapshots. Missing exact-epoch observations do not turn into current values for historical charts.
- Turnout is indexed from proposals and their recorded votes. Closing is the earliest recorded ratification, dropping, expiry or enactment. The six-epoch directory fallback is labelled `current`; older missing denominators are never filled with current stake.

Local SQL tests use `METRICS_TEST_DATABASE_URL` (or CI's `QUOTA_TEST_DB_URL`) with a disposable PostgreSQL database.
