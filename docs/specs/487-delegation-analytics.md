# Delegation analytics (#487)

Backend contract for [Analytics section 7.3](ui-ux/11-analytics.md#73-delegation-tab-analyticsdelegation).
Target: `release/2.0.0`. UI belongs to #493.

- R1: `GET /analytics/delegation?from=N&to=N` uses shared period validation,
  default 73 epochs, future clamping and 4096-epoch bound. Each series carries
  independent coverage, observation time and partial/unavailable state.
- R2: staked ada is partitioned address by address using db-sync `epoch_stake`
  and the last valid vote delegation or stake deregistration strictly before the
  epoch boundary. Voting-only addresses cannot enter this partition. Never
  subtract DRep voting power from staked ada. A background job reads it once per
  settled epoch through #476's read-only, network-checked `ChainHistorySource`
  and stores it in `delegation_stake_epochs`; requests read only that table, so
  db-sync load no longer depends on traffic or the requested period.
- R3: classify local chain delegation events as first, changed, removed. Match
  synthetic transfer departures with their incoming certificate; do not double
  count them. Ignore snapshot departures. Deduplicate addresses per epoch/category;
  same-target renewals are not changes. Unknown previous targets and amounts
  remain unknown (nullable counts/amounts), not invented first delegations or zero ada. Period change
  totals count distinct addresses, taking each address's last change amount.
- R4: return #478's delegating-address series unchanged, including its automatic
  options and its live-current-epoch behavior.
- R5: capture five size bands once per successfully reconciled epoch, from
  per-DRep delegator voting-power rows (amount_lovelace, the provider's delegated
  amount), excluding automatic options. Preserve the first observation. Reject
  ambiguous duplicate targets or invalid amounts; never snapshot partial syncs.
  The single edge constant seeds a lookup table used by the queue writer and is
  returned in the API. Lower edges are inclusive. Return counts, lovelace and
  shares at each epoch, and latestSize only for the requested final epoch.

## Decisions and provenance

Read ticket #487 and linked #476, #477, #478, #489, #493, #273 and #272,
merged spec MRs !784/!789, current analytics specs/services, root AGENTS/CLAUDE,
README/CONTRIBUTING, backend request validation and release stack decisions.
The ignored `.claude` constitution/spec directory is absent in this fresh clone;
the ticket and versioned spec are the applicable requirements.

Historical size-band backfill is not trustworthy from `delegation_vote` and
`epoch_stake` alone: epoch_stake is staked ada, not delegated voting power; #478
records counts, not address amounts. History therefore starts on the first full
reconciliation after migration. Empty earlier history is not zero. Size-band
shares exclude automatic options; the reused directory delegator series includes
them by its established definition. Observed sync snapshots are not falsely
claimed to have been captured at an exact ledger boundary.

Amounts use decimal-string lovelace throughout. Unknown event amounts null the
relevant total; event history without a completeness guarantee is partial.
No external provider fallback, deployment, remote CI trigger or merge is added.

## Verification and rollout

- Backend: `pnpm test --maxWorkers=6`, `pnpm typecheck`, `pnpm lint`,
  `pnpm exec prettier --check 'src/**/*.ts' 'test/**/*.ts'`, `pnpm build`.
- Queue: the same commands; the SQL specs require an isolated
  `METRICS_TEST_DATABASE_URL` / `QUOTA_TEST_DB_URL`.
- New tests cover actual stake partitions, deregistration/invalid certificates,
  native HTTP validation, transfer pairs, renewals, unknown previous targets and
  amounts, distinct period totals, edge inclusion, snapshot preservation,
  unavailable sources, gaps and migration up/down.
- The first post-migration full governance reconciliation starts size history.
  Before that the API reports missing snapshots, never a fake zero history.
- Staked-ada history (`delegation-stake-history` job, every 15 minutes at
  minutes 7, 22, 37 and 52 so it never starts with the treasury poll on the
  two-connection db-sync pool):
  - The API process consumes the queue and reuses the guarded
    `VOTER_HISTORY_DBSYNC_URL`, network and completeness gate of #476. It runs
    only when `DELEGATION_STAKE_HISTORY_SYNC_ENABLED=true`.
  - Each run stores at most eight epochs, oldest first, from the epoch after
    the first valid vote delegation. An epoch is eligible once its first block
    is `k` blocks deep (2160 mainnet, 432 Preview); the latest epoch therefore
    appears about half a day after its boundary and the series reports
    `partial` with `latest_epoch_not_settled` until then.
  - One epoch is one read-only snapshot of up to 30 s (background budget,
    capped at 60 s; requests keep 5 s): a single hash join of that epoch's
    `epoch_stake` with each address's last certificate. A stored epoch is never
    rewritten. A missing or inconsistent stake distribution stops the run with
    `source_gap` instead of skipping the epoch.
  - The API returns `stake_history_not_synced` before the first stored epoch
    and `epoch_stake_missing` (partial) for gaps inside the period.
- Go-live: grant the read-only db-sync role `SELECT` on `epoch_stake` (not in
  #455's grant list), confirm on Preview then mainnet that one epoch read fits
  the 30 s budget, then set `DELEGATION_STAKE_HISTORY_SYNC_ENABLED=true` on the
  API and check the job result and the stored range. Mainnet backfill from the
  first Conway delegation epoch (about 165 epochs) takes about five hours at
  eight epochs per run.
  Unsetting the flag pauses ingestion and keeps stored epochs.
- The event aggregation runs on the primary database in one ordered window pass
  per request (no per-event timeline scan) under a five-second
  `SET LOCAL statement_timeout`; a timeout makes only the changes series
  `source_unavailable`.
