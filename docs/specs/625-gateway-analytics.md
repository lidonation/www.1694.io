# #625: Gateway analytics rollout

This change migrates `GET /analytics/governance-actions`. It does not complete
R4 or authorize the R6 drop. The target is `release/2.0.0`, where the first
three slices already landed.

## Shipped behavior

- The existing `GatewayActions` snapshot supplies proposals and indexed
  freshness; historical outcomes reuse `actionStatus`. No per-proposal gateway
  requests are made for analytics. The response retains `proposals_sync` as a
  compatibility value for the horizon source when the proposals snapshot is used
  instead of the tip; the source itself is named Cardano gateway.
- Treasury proposal deposits are exact lovelace strings from epoch pots, not
  reconstructed from active proposals. Missing epochs are omitted with a
  `deposit_history_gap` reason rather than represented as zero. A completely
  failed series has `data: null`; when neither series is available the route
  returns 503. The existing chart handles unavailable series.
- Redis keys are network-scoped. Epochs at least two behind the response tip
  are permanent; the newest two have a 60-second TTL to allow near-tip
  corrections. Concurrent requests for the same epoch share the read, and a
  process starts no more than eight treasury reads at once. Boot warms at most
  the default 73-epoch window, stopping after the first batch with a gap.

## Local verification and release gates

The gateway fixtures cover historical expiry, ratification and drop,
cohort/median parity, precise deposits, gaps, stale bounds, outage isolation,
cache expiry and request coalescing. The HTTP test does not register a data
source, so no sync schema can accidentally satisfy the endpoint.

For **both mainnet and preview**, steady-state incremental cost for this
endpoint, per continuously busy process, is bounded by approximately 4,320
native requests/day with a working Redis cache: one shared `tip` and at most
two near-tip `treasury` misses per minute. Boot adds at most 73 treasury
requests with an empty cache; an epoch transition adds at most one read to
promote an expired near-tip key. An arbitrary uncached date range costs one
call per missing epoch (up to 4,096 by the API limit, or fewer in the actual
on-record window). These are worst-case costs for this slice, not measured
system totals. Failed treasury epochs back off for 60 seconds per process (at most 4,096
failed-epoch entries are retained); gaps remain absent rather than becoming
zero-valued pots. After the backoff, misses can recur, and the
application-wide `RequestBudget` still applies. Multiple processes and the
other gateway consumers share the 20,000/day ceiling: measure the real
network budget before approving the full migration.

Gateway timing is unverified. Record plan/elapsed evidence for `tip`,
`proposals` (full and open, including deep pages) and `treasury` (recent and old
epochs) on both networks against the 350 ms statement cap. HTTP elapsed time
alone is not database statement time. Do not infer this from mocked tests.

## Not migrated

- Delegation analytics needs historical network-wide stake-address membership
  and movements. The gateway catalogue provides per-address history and
  current per-DRep delegators; neither is an equivalent population snapshot.
  The existing readers and display remain unchanged.
- The remaining DRep and voting body aggregates, treasury dashboard and voting
  power history, stake/freshness helpers, directory/profile metrics and
  governance outlook have not been migrated or verified schema-free. The pots
  route alone is not a replacement for the treasury movement reconciliation,
  or for the distinct delegator totals used on profiles.
- The application-wide schema-absence test, remaining chart checks, and
  mainnet/preview timings and total request budget remain release gates. Leave
  the work item open and do not drop the synced tables.

## DRep analytics slice

`GET /analytics/dreps` no longer reads `governance_stake_epochs`,
`drep_epoch_stake`, `drep_analytics_epoch`, `proposals` or
`cardano_sync_completion`; `drep-analytics.sql.ts` is removed.

- `GatewayDRepDistribution` reads `drep-distribution/{epoch}` for voting power
  (exact lovelace strings: `active_lovelace` as delegated-to-DReps, the two
  always-options, and their total), registered (`dreps`) and active
  (`active_dreps`) counts. Concentration pages
  `drep-distribution/{epoch}/dreps` (active `drep1…` rows, at most 50 pages)
  and is accepted only when the pages sum to the summary's `active_lovelace`.
- Keys `analytics:drep-distribution:v1:{epoch}`; epochs at least two behind
  the gateway tip are permanent once concentration is complete, otherwise a
  60-second TTL. Reads are coalesced, failed epochs back off for 60 seconds,
  and the window starts at epoch 507 like the actions slice. Missing epochs are
  omitted with reason `gateway_epoch_gap`; when no epoch is available the route
  returns 503.
- Cost: 1 + ceil(DReps/100) requests per uncached epoch (about 12 on mainnet
  today), so a cold 73-epoch window is roughly 900 requests once; afterwards
  only the two near-tip epochs refresh, at most once a minute per process.
- `delegatingAddresses` is `unavailable` (`no_gateway_source`): the gateway has
  per-DRep delegator lists only, no per-epoch network-wide distinct count.
- `turnout` is `unavailable` (`not_migrated`): it needs per-action votes and
  closing-epoch per-DRep stake, which this slice does not read. Voting-bodies
  analytics therefore no longer receives DRep turnout cross-references.
