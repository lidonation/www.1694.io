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

- Delegation analytics: see "Delegation" below. Its service no longer reads
  synced tables; three of its four series have no exact gateway source.
- The remaining DRep and voting body aggregates, treasury dashboard and voting
  power history, stake/freshness helpers, directory/profile metrics and
  governance outlook have not been migrated or verified schema-free. The pots
  route alone is not a replacement for the treasury movement reconciliation,
  or for the distinct delegator totals used on profiles.
- The application-wide schema-absence test, remaining chart checks, and
  mainnet/preview timings and total request budget remain release gates. Leave
  the work item open and do not drop the synced tables.

## Delegation

`/analytics/delegation` no longer reads `delegation_stake_epochs`,
`drep_timeline_event` or `delegation_size_epochs`. Each series was checked
against the gateway catalogue; none below is approximated. Unavailable series
keep their shape with `status: "unavailable"`, a bounded `reason` and no
points, and the existing per-chart unavailable state renders them.

| Series                       | Gateway candidate                                                   | Outcome                         | Reason                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stakedAda`                  | `drep-distribution/{epoch}` totals, `spo-distribution/{epoch}` sums | Unavailable                     | `gateway_stake_split_not_equivalent`: the series is each address's `epoch_stake` classified by its latest vote delegation before the epoch. `drep_distr` is voting power (stake plus rewards, whether or not pool-delegated), so DRep plus automatic totals cannot be subtracted from pool stake to give "no governance delegation".                      |
| `changes`, `changedInPeriod` | `activity/events?category=delegation`, `activity/epochs/{epoch}`    | Unavailable                     | `gateway_delegation_movements_not_reproducible`: events carry no stake amounts, no stake deregistrations (removed), and no previous target; resolving first/changed needs one `stake/{address}/delegations` read per event, outside the request budget. Epoch counts are certificates, not addresses. History is also gated by `activityHistoryComplete`. |
| `sizes`, `latestSize`        | none                                                                | Unavailable                     | `gateway_size_bands_not_available`: no per-address stake list for the network.                                                                                                                                                                                                                                                                            |
| `delegators`                 | unchanged                                                           | From the DRep analytics service | Migrated with that service, not here.                                                                                                                                                                                                                                                                                                                     |

The response stays `200` while the chain epoch is known, so the delegator
chart is unaffected; a missing chain epoch is still `503`.
