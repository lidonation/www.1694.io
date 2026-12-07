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
- The remaining DRep and voting body aggregates, voting power history, stake/freshness helpers, directory/profile metrics and
  governance outlook have not been migrated or verified schema-free. The pots
  route alone is not a replacement for the distinct delegator totals used on
  profiles.
- The application-wide schema-absence test, remaining chart checks, and
  mainnet/preview timings and total request budget remain release gates. Leave
  the work item open and do not drop the synced tables.

## Treasury slice

`GET /analytics/treasury` no longer reads `treasury_epochs`,
`treasury_movements`, `treasury_history_sync`, `proposals`,
`proposal_withdrawals` or `cardano_sync_completion`; their writers were removed
with chain sync, so those rows are frozen.

- **Horizon.** The shared cached tip. Without it the route returns 503; there
  is no fallback to the frozen checkpoint, so `horizonSource` is always
  `chain`.
- **Pots** come from `GatewayTreasury`, which now caches the whole pot row
  (`treasury`, `reserves`, `fees` and the three deposit pots) under
  `analytics:treasury-pots:v1:<epoch>`, with the same permanence, 60-second
  near-tip TTL, coalescing, eight-read limit and failure backoff as before.
  The governance-actions deposit series reads the same entries, so the two
  routes share one request per epoch. Missing epochs are omitted with
  `history_gap`.
- **Withdrawals, Net Change Limit and groups** use treasury withdrawal actions
  from the shared `GatewayActions` snapshot, with each action's exact total
  summed from its cached recipients (already warmed at boot and permanent).
  Lifecycle buckets are as of the period end. An amount that cannot be read
  drops that action and adds `withdrawal_amount_gap:<count>`; the Net Change
  Limit sum is then `null` rather than an understatement.
  `/treasury/withdrawals` lists only enacted actions, so it cannot supply
  requested, in-voting or expired totals and is not used.
- **Groups** (`funding_groups`, `funding_cycle_actions`) are app-owned and stay
  in Postgres.
- 503 when the tip is unavailable or when both the pots and the proposals
  snapshot are.

### Unavailable from this slice

These parts return `status: unavailable`, `data: null` and a fixed reason. The
existing chart lists them as unavailable sources.

| Part        | Reason                                     | Why                                                                                                                                                         |
| ----------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `income`    | `income_breakdown_not_served_by_gateway`   | The split of treasury growth into fees and reserves shares was derived by the removed sync. Pots alone cannot separate them from donations and withdrawals. |
| `donations` | `treasury_movements_not_served_by_gateway` | No gateway route lists donation transactions, unreturned deposits or pot transfers. Donor names stay in Postgres but have nothing to attach to.             |
| `out`       | `withdrawal_payouts_not_served_by_gateway` | Paid, unpaid and legacy treasury reward payouts per epoch have no native route. Enacted withdrawals are still served under `withdrawals`.                   |

The Koios treasury client (`KOIOS_TREASURY_URL`) returns only the balance for
an epoch, which the pots already include, so it does not cover any of these.
Restoring them needs new gateway routes over db-sync's `tx.treasury_donation`,
`reward_rest` and `instant_reward`.

Request cost: for a cached period this route adds no pots requests beyond the
governance-actions slice. A new arbitrary range costs one `treasury` call per
missing epoch. A withdrawal action not yet in the cache costs one paginated
recipient read, once.
