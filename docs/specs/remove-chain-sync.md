# Remove chain sync from the app database

Release 2.0.0. Supersedes the indexed-fallback requirements of
`drep-directory-gateway.md`, `drep-directory-pinned-gateway.md`,
`drep-profile-gateway.md`, `committee-epoch-state.md`,
`gateway-drep-voting-power-history.md` and the legacy-mode requirement (R2) of
`04-gateway-failure-isolation.md`.

## Goal

The app database stops holding copies of Cardano chain data. Every chain read
happens at request time through the Cardano gateway (`CARDANO_API_URL`,
Blockfrost-compatible v0 plus `/api/v2/governance/*`) or the Koios gateway
(`KOIOS_TREASURY_URL`). When a gateway is unconfigured, unreachable or has no
route for the data, the request fails with a `503` naming the missing source.
Nothing falls back to stale indexed rows, empty lists or "unavailable" placeholders.

The app database keeps only app-owned data: accounts, sessions, claims,
signatures, entities, wallet links, notes, comments, reactions, funding groups,
budget cycles, notifications and attachments.

**Off-chain data can still be synced.** The rule covers Cardano chain data
only. Off-chain proposal data imported from outside sources is app-owned, and
background jobs may keep syncing it into the database. That covers today's
funding-cycle proposal lists and future Ekklesia support
(<https://github.com/lerna-labs/ekklesia-docs>). This spec adds no new
off-chain sync.

## Requirements

### R1. No chain writers

- `queue-backend` stays as the worker service for app-owned and off-chain
  jobs. Delete its chain-sync code:
  - the `stake-sync`, `governance-sync`, `proposals-sync`, `drep-votes-sync`,
    `timeline-watcher`, `committee-state`, `drep-stake-epoch`,
    `delegator-stake-epoch` and `cip179-index` workers;
  - the `treasury-history` and `delegation-stake-history` schedules;
  - `governance/`, `cip179/` and `adder-shadow/`;
  - pool metadata and stake history;
  - the sync-run and budget helpers that only sync uses;
  - the synced entities and migrations;
  - the `/sync-trigger` controller and `job:trigger*` scripts.

  On boot, it removes the Redis schedulers of the retired queues.
- Delete the backend chain writers:
  - `treasury-history` worker, store and source;
  - `delegation-stake-history` worker;
  - voter chain-history and impact-aggregate stores;
  - timeline reconciliation and timeline-figures cache;
  - `donation_donor_names` population, if it is derived from chain data.
- Delete dead code: `backend/src/queries/`,
  `backend/src/repository/cardano/cardano.repository.ts`, `adder-shadow`,
  `experiments/dingo-coverage`.
- No code may open a db-sync connection. Remove `VOTER_HISTORY_DBSYNC_URL`
  and every other `*_DBSYNC_*` setting.

### R2. App-owned jobs stay in `queue-backend`, off chain tables

Each job keeps running in `queue-backend`:

- **`drep-claim`.** Removed. It claimed a profile from a login's stake-key
  signature, which does not prove control of the DRep key. A profile is
  claimed only through `ClaimService` with a DRep-key proof. Any `drep-claim`
  jobs left in Redis are never processed. The backend keeps the `drep-claim`
  queue registration only for the Redis connection its login-challenge
  scripts borrow.
- **`wallet-link-proof`.** Runs every 2 minutes, unchanged apart from the move.
- **`budget-snapshots`.** Runs every minute. The `capture_budget_cycle_power`
  trigger read voting power from `dreps`; it is removed. When a `drep-poll`
  cycle closes, the funding-cycles service reads the tip from
  `GET /api/v2/governance/tip`. It then pages through
  `GET /api/v2/governance/drep-distribution/{epoch}/dreps` for the newest
  completed epoch, until `next_cursor` is `null`. It writes
  `budget_cycle_close` in the same transaction as the state change:
  - `powers` holds every DRep's power from that page set;
  - `epoch` is that epoch;
  - `source` is `gateway drep-distribution`.

  The frozen powers now come from one epoch's ledger distribution, not
  from indexed rows that may mix epochs. If any page fails, the close is
  refused with a `503` and the cycle stays open, so it can be closed again
  later. Existing `budget_cycle_close` rows and published results are
  untouched.
- **Live poll weighting.** While a `drep-poll` cycle is open, a vote is
  weighted, and eligibility shows the DRep's power, using the live
  `amount` from `GET /api/v0/governance/dreps/{id}`. It never reads `dreps`. A
  gateway `404` means the DRep has no power. Any other failure refuses the vote
  with a `503` and records nothing.

### R3. The gateway is mandatory

- **Required settings.**
  - `CARDANO_API_URL` and `CARDANO_API_PROJECT_ID` are required at startup in
    both services.
  - The backend also requires `CARDANO_NETWORK` (`preview` or `mainnet`) and an
    https `KOIOS_TREASURY_URL`.
  - The chart sets `CARDANO_NETWORK` from `cardanoApi.network`.
  - The deploy check (`ci/check-cardano-settings.sh`) fails without
    `KOIOS_TREASURY_URL`.
- **Removed settings.**
  - Legacy Blockfrost mode (`BLOCKFROST_NETWORK_*`, `*_FALLBACK`, the fallback
    failover and the fallback and IPFS quota scopes) is removed.
  - The CI preparation script and the chart strip these keys if a stored env
    file still has them.
- **Removed flags.** These flags are removed, and their gateway paths become
  unconditional:
  - `COMMITTEE_GATEWAY`, `DREP_VOTES_GATEWAY`, `DREP_DIRECTORY_GATEWAY`,
    `DREP_DIRECTORY_SNAPSHOT_GATEWAY`, `DREP_PROFILE_GATEWAY`,
    `GOVERNANCE_TIP_GATEWAY`;
  - `DREP_VOTING_POWER_HISTORY_ENABLED` and
    `DREP_NETWORK_VOTING_POWER_HISTORY_ENABLED`, in the backend and the
    frontend. The history cards still show on Preview only, because they use
    the Preview epoch calendar.
- **Kept flag.** `TREASURY_DREP_TURNOUT_ENABLED` stays. It switches a Preview
  pilot feature on and has no fallback.
- **Chain epoch.** It always comes from the gateway tip, and `data.network` must
  equal `CARDANO_NETWORK`.
- **Network id.** CardanoSigner and profile addresses take their network id
  from `CARDANO_NETWORK`, not the Blockfrost host.
- **No silent fallbacks.** Every catch that logs and continues with indexed
  data, `null`, or an "unavailable" object is removed. This covers:
  - the DRep directory, the pinned directory and the DRep figures;
  - the DRep profile and metadata;
  - DRep votes, which lose their DB vote SQL;
  - committee reads, which lose their DB committee SQL;
  - the governance tip retry;
  - the treasury metrics.

  An in-memory cache may keep serving the last list it read from the gateway.
  Gateway errors reach the client as `503`, and a gateway `404` as `404`.
- **Parts degrade loudly; whole answers fail.** Decided 2026-12-07.
  - A response made of several independent parts may mark one part
    `unavailable` when its gateway read fails. One example is a tally's DRep,
    SPO and committee bodies. The other parts are still served. The failure is
    logged, retried after a short hold, and never replaced by stored data.
  - An endpoint whose whole purpose is the failed data returns `503` instead,
    for example a committee-only read.
  - The UI shows the part as unavailable. It never shows zero, an empty list or
    "none", and it never decides an outcome (such as an action passing) that
    depends on the missing part.

### R4. Every chain read maps to a gateway route

Features keep working by reading the gateway's db-sync routes. The contract is
the infra repo's `wiki/reference/gateway-dbsync-governance-catalogue.md`.

Native `/api/v2/governance` routes return an envelope with `epoch`,
`block_height` and `updated_at`. Those envelope fields replace every
`cardano_sync_*` and `sync_state` freshness read. Lists page by cursor: pass
`next_cursor` as `after`, `limit` ≤ 100.

| Feature | Gateway route |
| --- | --- |
| Governance action list, filters, lifecycle status | `GET /api/v2/governance/proposals` (`type`, `status`, `order`) |
| Governance action detail | `GET /api/v0/governance/proposals/{tx}/{index}` |
| Action metadata and title | `GET /api/v0/governance/proposals/{tx}/{index}/metadata`, `GET /api/v2/governance/anchors/{hash}` |
| Action tally (DRep, SPO, CC) | `GET /api/v2/governance/proposals/{tx}/{index}/tally` |
| Action vote rows, voter votes, vote history | `GET /api/v2/governance/votes` (`proposal`, `voter_role`, `voter`) |
| Treasury withdrawal amounts | `GET /api/v0/governance/proposals/{tx}/{index}/withdrawals`, `GET /api/v2/governance/treasury/withdrawals` |
| Treasury pots and history | `GET /api/v2/governance/treasury` (`from`, `to`), Koios `/totals` |
| Committee and its epoch state | `GET /api/v2/governance/committee?epoch=` |
| DRep directory and profile | Pinned `drep-directory` routes (never the full `GET /api/v0/governance/dreps` list), `GET /api/v0/governance/dreps/{id}` |
| DRep stake per epoch, network DRep power | `GET /api/v2/governance/drep-distribution/{epoch}` (and `/dreps`), `GET /api/v0/governance/voting-power/drep-summary` |
| DRep history and timeline | `GET /api/v2/governance/dreps/{id}/history`, `…/dreps/{id}/timeline` |
| DRep delegators | `GET /api/v2/governance/dreps/{id}/delegators` |
| Delegator stake and delegation history, voter chain history | `GET /api/v2/governance/stake/{stake_address}/history`, `…/delegations` |
| SPO power and default votes | `GET /api/v0/governance/voting-power/spo/{id}`; an action's SPO default votes come from its tally (`spo.lovelace.always_abstain`, `always_no_confidence`), not `spo-distribution/{epoch}` (#635) |
| Tip, epoch boundaries | `GET /api/v2/governance/tip` |

**Aggregates.** Analytics series, governance-action sorts, voter impact and
timeline figures are computed at request time from these routes. Closed
epochs and finished actions never change, so their results may be cached in
Redis with a TTL. Results for the current epoch or open actions use a short
TTL. A cache entry is never written to Postgres, and a cache miss always goes
to the gateway.

**Governance action read layer** (`GatewayActions`, decided 2026-12-07).
Preview has about 1,600 actions and mainnet about 170. Re-reading the whole
list for each request would exceed the daily request budget, so the list is
cached as follows:

- **The action list** is held in memory in each backend process.
  - The whole list is read every 15 minutes.
  - The open actions are re-read every 60 seconds. An action that has left the
    open list is re-read on its own.
  - A lookup of an unknown action re-reads the open list at most every
    5 seconds.
  - A failed refresh keeps serving the last list and is retried after
    60 seconds. With no list yet, the request returns `503` and the read is
    retried after 5 seconds.
- **Unchanging gateway answers** are kept in Redis with no expiry, under
  `chain:<network>:` keys:
  - anchor documents (db-sync's fetched copy, keyed by hash and URL);
  - withdrawals;
  - governance descriptions.

  An anchor that db-sync has not fetched yet, or could not fetch, is held in
  memory for 10 minutes and then asked about again.
- **Warm-up.** On boot, a background warm-up fills Redis with every anchor and
  treasury withdrawal. It stops with a single warning at the first gateway
  failure.
- **Epoch dates** are computed from the tip's epoch length and start time.
  Without a tip they stay unknown (logged) and the rest of the read answers.
- **Searches** match only titles already in Redis or memory, so one search
  never becomes a gateway request per action. Only the returned page or
  results read a missing title from the gateway. Withdrawals are also kept in
  process memory, so sorting by withdrawal size does not re-read them.
- **Unknown lookups** wait for the failed-refresh retry like every other read.

**DRep vote log** (`GatewayVotes`). The activity feed reads every DRep vote,
which is about 400 gateway pages on mainnet.

- Full pages are shared only within fixed 15-minute generations. The tail is
  refreshed at most once a minute. Restarted replicas use the same generation;
  legacy permanent page keys are ignored. New page keys expire in Redis.
- Every new generation rebuilds from the first page. Tail refreshes and failed
  reads cannot extend a generation. During an outage an unexpired log may be
  served; after expiry the reader returns 503, with a five-second retry cooldown.
  A load crossing its generation boundary is discarded rather than published.
- This bounds cache retention, not finality. A rollback can remain visible until
  the next generation, and live pages are not an atomic chain snapshot. Immediate
  canonical recovery still requires a gateway checkpoint/rollback-aware cursor.
  The native activity route has that cursor, but both networks currently have
  `governanceActivity` and `activityHistoryComplete` disabled; this change does
  not enable them or silently substitute another provider.
- Capacity trade-off: roughly 400 cold reads per 15 minutes (about 27/minute
  amortized per independently warming replica), plus tail reads. Shared Redis
  pages reduce duplication, but simultaneous cold loads are not distributed-lock
  coalesced. Verify capacity before making this mitigation ready for release.
- `counted` on a retained row is only the value when that page was read. Consumers
  derive the latest vote from chain order, never from that cached flag.

**Survey, note-key and pool routes.** These were added on 2026-12-07
(2lovelaces/infrastructure #83–#85, MRs !476, !477, !479):

| Feature | Gateway route |
| --- | --- |
| CIP-179 surveys, questions, responses, cancellations | `GET /api/v2/governance/surveys`, `…/surveys/{tx}/{index}`, `…/surveys/{tx}/{index}/responses`, `…/surveys/cancellations`, `…/surveys/malformed` |
| Note-key announcements (label 16941) | `GET /api/v2/governance/dreps/{id}/note-keys`, `GET /api/v2/governance/note-keys` (paths as proposed in #84; confirm against the catalogue when R4 is built) |
| Stake pool metadata | `GET /api/v0/pools/{id}/metadata`, `GET /api/v2/governance/pools/metadata?ids=` (as proposed in #85; confirm likewise) |

Every chain read now has a route, so no endpoint is left without a gateway.

**Errors.** A gateway `503`, an unknown route (`404 Query not Found!`) or a
timeout reaches the client as `503` naming the feature. A ledger `404` reaches
the client as `404`. The frontend shows its error state, never an empty list.

### R4a. Gateway routes are a release gate

The gateway drops its per-route on/off switches (`dbsync.routes.*`,
`drepVotesComplete`, `mainnetPromotion` and the rest). Every route is always
mounted, and is served from db-sync by default. When db-sync lacks the data,
that request falls back to Koios inside the gateway. The fallback is the
gateway's concern: 1694.io never falls back itself. Before this branch deploys
to a network:

- the switchless gateway is deployed there, and every R4 route has passed the
  catalogue's plan, parity and load checks;
- `ci/check-cardano-settings.sh` probes each route at deploy time, and the
  deploy fails on any non-`200`.

### R5. App reads stop joining chain tables

App-owned endpoints that join chain tables: entity registry, funding groups,
entity wallet links, notes, comments, proposal metrics, notifications,
constitution, site claims and govtool sessions.

- If the chain field is required by the response, fetch it from the gateway
  per request.
- If the field is only display enrichment and the gateway has no route for it,
  remove the field from the response contract and the frontend.

These features keep their current behaviour:

- **Cycle mandate** (`CycleMandateService`). Reads the mandate action through
  the gateway action-detail and tally routes.
  - A ledger `404` keeps the existing `not imported` state, renamed
    `not found`.
  - A gateway failure fails only the mandate panel
    (`{ availability: 'unavailable' }`), never the whole cycle page.
- **Entity funding** (`EntityFundsService`, `governance-action-funding.ts`).
  Reads the action type, lifecycle (ratified and enacted epochs) and withdrawal
  amounts from the gateway, instead of `ACTION_RECORD_SQL`. The app-owned
  links in `funding_cycle_actions` and in the cycle `proposalList` stay as they
  are.
- **Entity profile** (`EntityProfileService`).
  - The chain epoch comes from the tip route.
  - Governance actions are the app's `entity_governance_actions` rows, each
    enriched from the gateway action-detail route, with up to 8 requests at
    a time.
  - Freshness comes from the gateway envelope, not `cardano_sync_completion`.
- **Off-chain proposal lists and DRep polls.** These stay app-owned and
  unchanged, except for poll weighting (R2).
- **Voting Center** (`activeActions` and `assignments` in
  `action-surveys/action-survey.store.ts`, `voting-center/drep-queue.store.ts`).
  Live actions, the DRep's votes, its delegators and the treasury come from the
  R4 proposal, vote (`voter_role=drep`), DRep delegator and treasury routes.
  Survey assignment and delegator signals need CIP-179 surveys and responses,
  which are not yet routed, so `GET /voting-center/queue` and
  `GET /voting-center/actions/{ref}/review` answer `503` until that route ships.

The hourly vote-notification cron reads DRep votes from the gateway
(`GET /api/v2/governance/votes?voter_role=drep`) instead of `proposal_votes` and the sync-time repository.

### R6. Drop the synced tables

One migration drops every chain-sync table, together with its functions,
triggers and indexes:

- DReps, delegators and proposals: `dreps`, `drep_delegators`,
  `drep_timeline_event`, `proposals`, `proposal_metadata`, `proposal_votes`,
  `proposal_vote_history`, `proposal_withdrawals`;
- epochs, committee and stake: `governance_epochs`, `sync_state`,
  `drep_epoch_stake`, `committee_epoch_states`, `committee_epoch_members`,
  `governance_stake_epochs`, `governance_stake_epoch_members`,
  `delegation_stake_epochs`, `delegator_stake_epochs`,
  `delegator_stake_epoch_members`, `drep_stake_epoch_provenance`,
  `drep_analytics_epoch`, `delegation_size_epochs`;
- treasury and timeline: `treasury_epochs`, `treasury_movements`,
  `treasury_history_sync`, `timeline_event_gap`, `timeline_source_coverage`,
  `timeline_snapshot_observation`;
- voter history and pools: `voter_chain_history`, `voter_chain_certificate`,
  `voter_impact_history`, `voter_impact_vote`, `governance_pool_metadata`;
- sync bookkeeping: `cardano_sync_run`, `cardano_sync_stage`,
  `cardano_sync_completion`, `cardano_request_budget`;
- CIP-179: `cip179_*`, `note_key_announcements`.

The migration's `down` recreates the tables without their data. The release
notes state that the drop is irreversible.

App tables must not reference these tables. The survey pin and definition
foreign keys to `proposals` are dropped with slice 2 of R4, because a pin for an
action the sync never stored would otherwise fail. `donation_donor_names`
still references `treasury_movements`; that key goes with the treasury slice.

Before the drop, the migration fails if an app-owned table still has a foreign
key to any of these tables.

### R7. Operations

- Remove the `governance-indexer` service from `docker-compose.yaml`.
  `queue-backend` stays.
- Remove from Helm:
  - `deployment.governance-indexer.yaml` and the `governanceIndexer.*` values;
  - the queue's Cardano node socket sidecar and `nodeSocket` value;
  - the queue's db-sync settings.

  The queue deployment, secret and service stay.
- Remove from CI:
  - the `deploy-indexer-preview` and `deploy-indexer-production` jobs;
  - `GOVERNANCE_INDEXER_*`, `INDEXER_TAG` and `DEPLOY_CARDANO_DBSYNC`;
  - the indexer jobs from the deploy-config tests.

  `build_queue_backend` and `test_cardano_quota` stay: the quota tests cover
  the gateway client `queue-backend` still uses.
- Remove from the Makefile: `sync-*`, `clean-db-and-sync`, `quick-sync`,
  `db-clean-governance`, `governance-indexer-*`, `build-governance-indexer` and
  `governance-db-shell`. Keep `db-stats`, limited to app tables, and the
  queue targets.
- Update `CLAUDE.md`, `README.md`, `CLI_COMMANDS.md`, `docs/cardano-api.md`
  and `docs/roadmap.md`. Delete `GOVERNANCE_INDEXER_DEPLOYMENT.md`.

## Delivery

All changes land on `feat/remove-chain-sync`, based on `release/2.0.0`, as
commits in this order:

1. R1, R2 and R7: chain writers removed, app jobs off chain tables, ops updated.
2. R3: gateway mandatory.
3. R4 and R5: readers.
4. R6: drop migration.

The drop migration lands last, so no deployed reader ever queries a dropped
table.

## Test cases

- **R1.**
  - `queue-backend` registers only the `wallet-link-proof` and
    `budget-snapshots` queues.
  - On boot it removes every retired chain-sync scheduler.
  - No source file imports a db-sync client or writes a chain table.
- **R2.**
  - A login never claims a DRep profile (`cardano-signer-session.spec.ts`).
  - Closing a `drep-poll` cycle pages `drep-distribution` to the last cursor
    and writes `budget_cycle_close` with every DRep's power, the epoch and the
    source `gateway drep-distribution`.
  - A failure on any page returns `503`, writes no `budget_cycle_close` row,
    and leaves the cycle open. A second close then succeeds.
  - Live poll weighting reads the gateway DRep detail, never `dreps`; a gateway
    `503` refuses the vote and records no weight.
  - `wallet-link-proof` and `budget-snapshots` keep their `queue-backend` schedules.
- **R3.**
  - Startup fails without `CARDANO_API_URL`, `CARDANO_API_PROJECT_ID` or
    `KOIOS_TREASURY_URL`.
  - A gateway 5xx or timeout on the directory, profile, committee, tip or
    treasury endpoints returns `503`, never indexed data or a placeholder.
  - A gateway `404` on a DRep profile returns `404`.
- **R4.**
  - Each feature in the R4 table is served from its mapped route, stubbed with
    fixtures shaped like the gateway's db-sync SQL fixtures.
  - Every page of a paged list is followed until `next_cursor` is `null`.
  - Freshness fields come from the envelope `epoch` and `updated_at`.
  - A cached closed-epoch aggregate is served without a gateway call. A cached
    open-epoch aggregate expires and is read again.
  - An unknown route (`404 Query not Found!`), a gateway `503` or a timeout
    returns `503` with the feature name. A ledger `404` returns `404`.
  - CIP-179 surveys, note keys and pool metadata come from their gateway routes.
  - Boot warms the DRep vote log in the background. A request during the
    warm-up shares that load, and a warm-up failure logs one warning.
  - The activity feed names a DRep whose gateway voter ID is CIP-129.
  - The frontend renders the error state, not an empty state.
- **R3, partial failures.**
  - When the gateway cannot answer for the committee, a tally marks the
    committee unavailable, keeps the DRep and SPO bodies, and leaves the
    outcome undecided.
  - A committee-only endpoint returns `503`.
  - The frontend renders "unavailable", never zero or an empty list.
- **R4a.**
  - The deploy check fails when any R4 route answers anything but `200`.
- **R5.**
  - Entity, funding-group, note, comment and notification endpoints return
    app data without querying any dropped table. This is asserted against a
    schema where those tables are absent.
  - The cycle mandate renders from the gateway. A ledger `404` gives
    `not found`. A gateway `503` marks only the mandate panel unavailable, and
    the cycle page still returns `200`.
  - Entity funding shows the same awarded, distributed and returned figures
    for a fixture treasury-withdrawal action as before the change.
  - The entity profile lists its governance actions with gateway status and
    gateway freshness.
  - The vote-notification cron reads votes from `GET /api/v2/governance/votes`.
  - The Voting Center queue and action review query no dropped table, and
    answer `503` while CIP-179 responses have no gateway route.
  - DRep match and the delegator record check the CIP-179 index cursor against
    the gateway (`blocks/latest` and `blocks/{hash}`), not a db-sync
    connection. The record reads delegation certificates from
    `stake/{address}/delegations` and DRep votes from
    `GET /api/v2/governance/votes`. When a vote, an answer and a delegation
    certificate fall in the same slot, their order comes from the transaction
    position in `txs/{hash}`, read only for those ties.
- **R6.**
  - After migration, none of the listed tables exist.
  - The migration fails if an app foreign key references a listed table.
  - The `down` migration recreates the schema.
- **R7.**
  - `helm template` renders no `governance-indexer` resources, no node socket
    sidecar and no queue db-sync settings, and still renders the queue
    deployment, secret and service.
  - `docker compose config` lists no `governance-indexer` and still lists
    `queue-backend`.
  - The `ci/tests` scripts pass.
