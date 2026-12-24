# #625: Gateway analytics rollout

This change migrates `GET /analytics/governance-actions`. It does not complete
R4 or authorize the R6 drop. The target is `release/2.0.0`, where the first
three slices already landed.

## Shipped behavior

- `GatewayActions.listActions()` supplies proposals and indexed freshness
  (the in-memory snapshot was removed by #634); historical outcomes reuse
  `actionStatus`. No per-proposal gateway
  requests are made for analytics. The response retains `proposals_sync` as a
  compatibility value for the horizon source when the action list's indexed
  point is used instead of the tip; the source itself is named Cardano gateway.
- Treasury proposal deposits are exact lovelace strings from epoch pots, not
  reconstructed from active proposals. Missing epochs are omitted with a
  `deposit_history_gap` reason rather than represented as zero. A completely
  failed series has `data: null`; when neither series is available the route
  returns 503. The existing chart handles unavailable series.
- Redis keys are network-scoped. Epochs at least two behind the response tip
  are permanent; the newest two have a 60-second TTL to allow near-tip
  corrections. Concurrent requests for the same epoch share the read, and a
  process starts no more than eight treasury reads at once. An hourly queue
  job fills the default 73-epoch window (#814); a page reads what is missing.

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
gateway's provider limits still apply. Multiple processes and the
other gateway consumers share the 20,000/day ceiling: measure the real
network budget before approving the full migration.

Gateway timing is unverified. Record plan/elapsed evidence for `tip`,
`proposals` (full and open, including deep pages) and `treasury` (recent and old
epochs) on both networks against the 350 ms statement cap. HTTP elapsed time
alone is not database statement time. Do not infer this from mocked tests.

## Voting bodies (`GET /analytics/voting-bodies`)

No synced table is read. `BODY_ACTIONS_SQL` (proposals +
`cardano_sync_completion`), `TALLY_VOTES_SQL`, the `governance_stake_epochs`
distributions and `BODY_POOL_COVERAGE_SQL` are gone from this route, and so is
its dependency on the DRep analytics service.

- Closed actions come from `GatewayActions.listActions()`. The closing
  epoch is the earliest of ratified/dropped/expired/enacted, as
  `CLOSED_EPOCH_SQL` defined it; actions closing after the tip are ignored.
  The series' `latestEpoch`/`updatedAt` are the list's indexed point.
- Per-body counts and lovelace come from `GatewayVotes.tallies`, i.e.
  `/proposals/{tx}/{idx}/tally` weighed at `power_epoch` and passed through the
  canonical `calculateTally` (thresholds, bootstrap, SPO default votes from
  the tally's `spo.lovelace.always_abstain` / `always_no_confidence` since
  #635, committee seats from `/committee` and the action's committee
  `/votes`). A closed action's tally and votes are final, so they sit in the
  network-scoped Redis cache permanently; no extra request is made for the
  raw lovelace.
- DRep and SPO turnout = cast lovelace / (cast + `not_voted`). That is the
  active stake of the body at `power_epoch`; inactive DReps and the
  `always_*` options are outside it, matching the directory turnout
  definition. Committee turnout stays seat-based.
- Gaps are not zeroed: an action whose tally cannot be read is omitted from
  the points (its type still counts in `closedActions`) and both series turn
  `partial` if any tallies remain. If all tallies fail, both series are
  `unavailable` and the known `closedActions` still renders. A body with
  `lovelace: null` keeps cast shares unavailable and turnout `null` with
  `drep_turnout_unavailable` or `complete_pool_snapshot_unavailable`.
- Committee seats and terms use `/committee?epoch` per period epoch as
  before. They do not depend on proposals or vote history; resolving old hot
  keys is only needed for turnout, not seats or terms. Committee history is
  read alongside the tallies, not after them, and is `unavailable` when no
  period epoch answers. The route returns 503 when neither the tip nor
  proposals can establish the period, or when both the proposal list and
  committee history are unavailable.

Unavailable or changed:

- `coverage.poolSnapshotsFromEpoch` is now the earliest `power_epoch` with SPO
  lovelace among the tallies of this response, not a network-wide
  "pool snapshots complete from" epoch. The gateway has no route for that
  claim without probing `/spo-distribution` epoch by epoch; it is `null`
  when no tally in the period carries SPO lovelace.
- `cast_power_exceeds_snapshot` can no longer occur (the denominator includes
  the cast stake) and `current_stake_denominator` / `drep_turnout_source_partial`
  are no longer emitted: there is no current-stake fallback.
- Cost: on a cold cache, about two reads per closed action in the window (tally
  and committee votes; SPO default votes come with the tally since #635)
  plus one `/committee` per epoch;
  afterwards closed actions cost nothing. Timings against the 350 ms cap are
  unmeasured.

## Not migrated

- Delegation analytics: see "Delegation" below. Its service no longer reads
  synced tables; three of its four series have no exact gateway source.
- The remaining DRep aggregates, voting
  power history, stake/freshness helpers, directory/profile metrics and
  governance outlook have not been migrated or verified schema-free. The pots
  route alone is not a replacement for the distinct delegator totals used on
  profiles.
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
| `changes`                    | `delegation-movements` (stake writer)                               | From the gateway when enabled   | Each address's governance delegation target at opening E against E+1: first, changed, removed; lovelace at E+1 (removed: at E). Flag `delegation-movements`. |
| `changedInPeriod`            | none                                                                | Unknown (`null`)                | Per-epoch aggregates cannot count distinct addresses across a period; never summed as if they could.                                              |
| `sizes`, `latestSize`        | `delegation-sizes` (stake writer)                                   | From the gateway when enabled   | Addresses delegated to an ordinary DRep at each opening, banded by staked lovelace; shares computed here. Flag `delegation-sizes`.                 |
| `delegators`                 | unchanged                                                           | From the DRep analytics service | Migrated with that service, not here.                                                                                                                                                                                                                                                                                                                     |

The response stays `200` while the chain epoch is known, so the delegator
chart is unaffected; a missing chain epoch is still `503`.

### Movements and size bands (#625 item 3)

The infrastructure stake writer stores both feeds with each staked-ADA split
(`docs/plans/delegation-movements-sizes.md` in the infrastructure repository);
`history.py` fills the published history. The backend reads them like staked
ADA: fixed 100-epoch windows, a 60-second network-scoped cache including gaps,
in-process coalescing, and the runtime switches `delegation-sizes`
(`DELEGATION_SIZES_ENABLED`) and `delegation-movements`
(`DELEGATION_MOVEMENTS_ENABLED`), both off by default and in Helm/CI. Off, a
series stays `unavailable` with its previous reason.

- Size bands: each point carries the five bands with addresses, lovelace,
  `delegatorShare` (addresses / all banded addresses x 100) and `lovelaceShare`
  (lovelace / banded lovelace x 100, four decimals); both null when the total
  is 0. `latestSize` is the point for the period's last epoch, else null.
- Movements: epoch E is settled only once opening E+1 is, so a period ending
  at or after the open epoch minus one is `partial` with
  `latest_epoch_not_settled`; a missing settled epoch is
  `gateway_delegation_movements_gap` (sizes: `gateway_delegation_sizes_gap`).
- A malformed or inconsistent window (wrong band count or ids, an epoch out of
  range or not settled, duplicates) is dropped as a gap, never repaired.
- Key figures (Delegation tab): staked ADA, delegators and the under-500 band
  read their series at the period's last epoch. When the series is `partial`
  with `latest_epoch_not_settled` (every settled epoch present, only the open
  tail missing), they read the newest settled epoch instead. Any other missing
  last epoch stays `—`, never an earlier value.

### Preview staked-ADA pilot

After validating the [gateway projection](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/blob/main/wiki/runbooks/gateway-delegation-stake-preview.md) for recent Preview epochs (parity, coverage and the 350 ms SQL cap), add `PREVIEW_DELEGATION_STAKE_ENABLED=true` as a project CI/CD variable scoped to the `preview` environment, then run the manual `app-preview` job. `app-preview` passes `false` whenever the variable is unset, so a one-off pipeline variable is switched off again by the next Preview deployment. Helm controls the switch as `analytics.previewDelegationStakeEnabled`; it defaults to `false` and the backend ignores it outside Preview. Verify `/analytics/delegation` and the chart after deployment. To roll back the reader, set the variable to `false` (or delete it) and rerun `app-preview`.

The pilot reads exact staked ADA, not DRep voting power. Fixed 100-epoch windows reuse the network-scoped Redis cache for 60 seconds, including gaps, so backfills and rollbacks are picked up after expiry. Requests for the same window coalesce in-process; the existing gateway request budget and per-request batching apply. The cold default period needs at most two calls, no more than 2,880/day for a continuously busy default range with a shared healthy cache (plus up to one newly touched window when the range shifts). An arbitrary cold period needs at most 42 calls; Mainnet adds zero. The response exposes only observations inside the selected period, leaves missing epochs as gaps and does not infer a global start. The projection records closed epochs only, so a period that ends at the open epoch is `partial` with reason `latest_epoch_not_settled`; `gateway_delegation_stake_gap` means a closed epoch is missing. Size bands and movements share this windowing and cache (`GatewayEpochSeries`, keys `analytics:<route>:v2:<window>`); see "Movements and size bands" above.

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
  from `GatewayActions.listActions({ type: 'treasury_withdrawals' })`, with
  each action's exact total summed from its recipients (cached permanently).
  Lifecycle buckets are as of the period end. An amount that cannot be read
  drops that action and adds `withdrawal_amount_gap:<count>`; the Net Change
  Limit sum is then `null` rather than an understatement.
  `/treasury/withdrawals` lists only enacted actions, so it cannot supply
  requested, in-voting or expired totals and is not used.
- **Groups** (`funding_groups`, `funding_cycle_actions`) are app-owned and stay
  in Postgres.
- 503 when the tip is unavailable or when pots, the treasury withdrawal
  list and cash-flow payouts are all unavailable.

### Money in and out

`/analytics/treasury` reads the exact cash-flow series from gateway
`/api/v2/governance/treasury/flow` in cached, aligned 10-epoch windows. The
series records closing epoch E: transactions in E and ledger effects at the
E+1 boundary. An open epoch, a missing closing boundary or an unavailable
source is never filled with zero. Payouts remain usable when the reward
income split is unreconciled; totals are withheld for incomplete periods.
The lifecycle series remains independent: an enacted proposal's requested
amount is not proof of an actual payout.

The gateway route must be enabled only after verifying completeness and query
cost on that network. If it is disabled, pots and governance withdrawals still
load. The Money in and out series contains only epoch totals and is independent
from the Donations card.

### Recorded donations

The Donations card on Preview and Mainnet reads the native, network-scoped
`/api/v2/governance/treasury/donations` transaction list. It reads at most four
50-row pages per refresh, with a six-second gateway deadline, single-flight
coalescing, and a 60-second network-scoped cache including failed reads. The
app filters these most recent records by the selected epoch range. A gateway
continuation failure or duplicate transaction cannot produce a subtotal. Rows
are indexed transaction evidence, not proof of complete history: the subtotal
is labeled partial, missing epochs are not filled with zero, and an
empty result is unavailable. The route does not supply deposits not returned;
paying addresses and donor naming are not inferred from transaction totals.

Before enabling the route on either network, verify writer coverage and the
partial index and query plans for first and continuation pages with the db-sync
owner. On Preview, check the two known 1,000 tADA donations in epochs 1509 and
1510 against the gateway result and the app; do not reuse that evidence for
Mainnet. Independently validate a known Mainnet donation against its chain and
the app before opening the switch to Mainnet traffic.

Request cost: for a cached period this route adds no pots requests beyond the
governance-actions slice. A new arbitrary range costs one `treasury` call per
missing epoch. A withdrawal action not yet in the cache costs one paginated
recipient read, once. Flow reads add one request per uncached aligned
10-epoch window, at most nine for the default 73-epoch period. Successful
windows and failed reads share a 60-second network-scoped cache; requests
for the same window coalesce in-process. The newest window is read first,
then at most two historical windows at a time. A failed window stops further
fan-out while retaining any verified points already read. A valid empty
window is a history gap, not a transport failure, so older windows are still
read. If the newest answer reports an indexed tip behind the requested
window, skip windows beyond that tip before reading older history. A disabled
route also backs off in-process for 60 seconds.

Treasury flow, recorded donations, delegation counts and delegation stake can
use a stale gateway tip. Keep source epoch and timestamp visible and mark
uncovered requested epochs as gaps. Staleness does not weaken history,
network or row validation. Projection and flow points must precede their
response's indexed tip; donations represent observed transactions only. This
policy is for historical analytics, not decisions about current authority or
key trust.

## DRep analytics slice

`GET /analytics/dreps` no longer reads `governance_stake_epochs`,
`drep_epoch_stake`, `drep_analytics_epoch`, `proposals` or
`cardano_sync_completion`; `drep-analytics.sql.ts` is removed.

- `GatewayDRepDistribution` reads `drep-distribution/{epoch}` for voting power
  (exact lovelace strings: `active_lovelace` as delegated-to-DReps, the two
  always-options, and their total), registered (`dreps`) and active
  (`active_dreps`) counts. Concentration is the same summary's
  `concentration` (`top10`…`top100`, percent of `active_lovelace`, ranked by
  the gateway with the directory's definition, #636); the per-DRep
  `…/dreps` pages are not read. A summary without a valid `concentration`
  (missing, null, incomplete, not numeric, out of 0–100 or out of order) keeps
  its other figures and gives `concentration: null`.
- Keys `analytics:drep-distribution:v1:{epoch}`; epochs at least two behind
  the gateway tip are permanent once they carry a concentration, otherwise a
  60-second TTL. Reads are coalesced, failed epochs back off for 60 seconds,
  and the window starts at epoch 507 like the actions slice. Missing epochs are
  omitted with reason `gateway_epoch_gap`; when no epoch is available the route
  returns 503.
- Cost: one request per uncached epoch, so a cold 73-epoch window is 73
  requests once; afterwards only the two near-tip epochs, and any epoch still
  without a concentration, refresh, at most once a minute per process. A
  gateway that does not serve `concentration` yet therefore costs up to 73
  requests a minute per process while the page is viewed.
- `delegatingAddresses` is `unavailable` (`no_gateway_source`): the gateway has
  per-DRep delegator lists only, no per-epoch network-wide distinct count.
- `turnout` reads the DRep amounts from the same gateway proposal tallies used
  by Voting Bodies, on both networks. Only a closed tally at the action’s
  exact closing epoch qualifies. Yes, no and explicit abstain count as cast
  stake; inactive stake and automatic options do not count. The six-epoch
  arithmetic mean includes actions just before the requested period, and
  missing closing tallies create gaps rather than zeroes.
