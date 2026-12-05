# Preview: reading governance data from db-sync

1694.io's existing app database is still populated by the existing queue workers. This experiment only changes the source for `/proposals` and `/proposals/:id`, and adds a voting-power history endpoint. The budget-proposal and Catalyst services, searchable DRep directory, live stake balances, UTxOs, fetched metadata, and transaction submission stay on their existing sources. No app schema migration or db-sync writes are required.

## Set up and roll back

For the first serving cutover in `voltaire-preview`, deploy the backend image built from this branch via the existing manual `app-preview` job. Set `GOVERNANCE_READ_SOURCE=dbsync` and leave `GOVERNANCE_DBSYNC_VOTES=false` in the Preview-only `ENV_FILE_BACKEND` supplied to that job. Use a dedicated reader secret for `GOVERNANCE_DBSYNC_URL`; do not put it in GitLab job arguments or source control. The current mode remains the code default and the production mode.

In the **Preview API backend only**, configure:

| Setting | Values |
| --- | --- |
| `GOVERNANCE_READ_SOURCE` | `current` (default; does not connect to db-sync), `compare` (serve app responses and sample differences), or `dbsync` (serve db-sync chain facts) |
| `GOVERNANCE_DBSYNC_URL` | Secret PostgreSQL connection URL for the Preview `cexplorer` database, required for `compare` or `dbsync`. Use a dedicated SELECT-only login and verified TLS when crossing a trust boundary. Do not use the db-sync writer or a database owner. |
| `GOVERNANCE_DBSYNC_VOTES` | `false` (default), or explicitly `true` after vote parity is verified. Only applies to `dbsync` mode. |

The login needs `CONNECT` on `cexplorer`, `USAGE` on schema `public`, and `SELECT` on `meta`, `block`, `tx`, `gov_action_proposal`, `stake_address`, `voting_procedure`, `drep_distr`, `drep_hash`, `pool_stat`, and `pool_hash`. Verify that it has no write grants or inherited privileged roles. The adapter uses a separate four-connection pool, a maximum of eight outstanding operations per API process, 1.5-second connection and per-statement timeouts, and read-only repeatable-read transactions. It refuses a non-Preview db-sync database or a tip older than 10 minutes. These settings do not confirm the age of the app's existing copy or finality of the chain tip.

To roll back, set `GOVERNANCE_READ_SOURCE=current` (or remove the setting) and restart only the API. No re-sync is needed. Current mode does not require a db-sync secret. Leave the existing workers running throughout.

## Preview procedure

1. Wait for db-sync to catch up. Set `compare` on the Preview API and exercise `GET /proposals?query=`, exact and partial proposal searches, and `GET /proposals/:id` on pending, ratified, enacted and expired actions. Include a proposal with a changed vote.
2. Check `db-sync comparison` logs for order, field, presence and vote-count agreement. Key-field comparison covers transaction/index, type, deposit, return address and lifecycle epochs; it does not prove equivalence of JSON descriptions, timestamps, action membership before the app's sync catches up, or weighted results. At most one comparison per API process is in flight, with a five-second sampling interval per operation. `ms` is the elapsed adapter read, not route latency.
3. Compare like-for-like API latency and error rate in `current` and `dbsync`, using the same request set and concurrency. In `dbsync`, `?query=` returns the latest 20 chain proposals, ordered by chain position. A full CIP-129 action ID is resolved directly; other searches retain the app-selected IDs and order before loading chain facts. Metadata and app timestamps remain app-owned when present; new proposals use block time for timestamps. If vote promotion is off, such new proposals have no app-cached counts yet.
4. Validate latest-vote comparisons across DReps, SPOs, and committee credentials before setting `GOVERNANCE_DBSYNC_VOTES=true`. Counts are unweighted; unavailable db-sync reads fall back to the existing app response. A healthy db-sync 404 is not treated as a failure.
5. Inspect `GET /governance-analytics/voting-power/:role/:credential?from=1198&to=1200` in `compare` or `dbsync`. Use a CIP-129 `drep1…` key/script ID for `drep`, or a `pool1…` ID for `spo`. Supply 1–90 completed epochs. Amounts are exact lovelace strings; absent snapshots are omitted, not assigned zero. HTTP 503 indicates the range or source is unavailable. This endpoint does not return weighted turnout or today's live balance.

## Disposable SQL fixture

The normal Jest run covers routing and config. To also exercise the db-sync SQL, create a fresh local database named `governance_adapter_test_<suffix>` on a disposable PostgreSQL instance bound to `127.0.0.1`. The fixture creates tables in `public`; do not use an existing app or db-sync database. From `backend/` run:

```sh
GOVERNANCE_ADAPTER_TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55429/governance_adapter_test_local' \
  yarn test --runInBand --runTestsByPath src/proposals/dbsync-governance.adapter.spec.ts
```
