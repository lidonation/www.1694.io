# CMS read-only views of external models

Staff in the private Payload CMS can browse every model the app does not write itself, without leaving the admin and without any way to change it. There are two kinds:

- **Chain models.** DReps, governance actions, votes, committee, epochs, delegation and treasury. These are read live from the Cardano gateway, following [remove-chain-sync](remove-chain-sync.md). The CMS never reads the app's chain-sync tables, which stop updating (R1) and are then dropped (R6).
- **Off-chain synced models.** Funding-cycle proposal lists and their results, written only by the `budget-upstream-*` workers in `queue-backend`. They are read from the app database through the `cms_governance_ro` login, which can only `SELECT` the `budget_upstream_*` tables. Future Ekklesia imports join this group.

These views add nothing to the CMS database. They are not Payload collections. App-owned tables are, through a read-only adapter: see [cms-app-models](cms-app-models.md). Like the existing app-settings view, they are custom admin views with server routes.

## Requirements

### R1. Access

- Only the Operator role can open the views, and today the only Operator is the project admin. Editors and Publishers get `403`, and anonymous requests get `401`. Opening the views to more roles is a separate decision.
- The server routes accept only `GET`. Any other method gets `405`.
- No view shows wallet keys, account data, private notes or anything else the app considers private. Only public chain data and the published off-chain lists are shown.

### R2. Chain models (gateway)

The CMS gets its own gateway client key per environment, in Secret `cms-payload-gateway` with key `CARDANO_API_PROJECT_ID`, so it can be revoked without touching the backend. Chart values: `gateway.url` (base URL with no credentials, validated the same way as the backend's `CARDANO_API_URL`) and `gateway.projectIdSecret`. The CMS NetworkPolicy allows egress only to the gateway's host and port.

| View | Gateway routes |
| --- | --- |
| Governance actions: list with type and status filters, plus detail | `GET /api/v2/governance/proposals`, `GET /api/v0/governance/proposals/{tx}/{index}/metadata`, `GET /api/v2/governance/proposals/{tx}/{index}/tally` |
| Votes for an action or a voter | `GET /api/v2/governance/votes` (`proposal`, `voter_role`, `voter`) |
| DReps: list, plus detail with stake per epoch | `GET /api/v2/governance/drep-distribution/{epoch}/dreps`, `GET /api/v2/governance/drep-distribution/{epoch}` |
| Delegators of a DRep, stake history | `GET /api/v2/governance/stake/{stake_address}/history`, `…/delegations` |
| Committee for an epoch | `GET /api/v2/governance/committee?epoch=` |
| Treasury pots and withdrawals | `GET /api/v2/governance/treasury`, `GET /api/v2/governance/treasury/withdrawals` |
| Tip and current epoch, shown in every view header | `GET /api/v2/governance/tip` |

- Each request goes to the gateway at request time. There is no cache beyond the request and no copy in any database.
- Lists page through the gateway's own pagination. The CMS never fetches every page up front.
- If the gateway times out (5 s), errors or returns a malformed envelope, the route answers `503` with `code: "gateway_unavailable"`, and the view says the chain data is unavailable. It never shows partial or old data as current.
- Each view shows the envelope's epoch and freshness, so staff can see how current the data is.

### R3. Off-chain synced models (app database)

Chart values: `externalDb.secret`, which names Secret `cms-governance-db-ro` (keys `username`, `password`, `host`, `port`, `dbname`). The CMS NetworkPolicy allows egress to the app's CNPG instances on 5432 in the same namespace. Production reads a replica through `-ro`; Preview runs a single instance, so its Secret names `-r`.

| View | Tables |
| --- | --- |
| Funding-cycle sources and their sync status | `budget_upstream_source` |
| Upstream proposals: list by source, plus detail | `budget_upstream_proposal` |
| Results and recertifications | `budget_upstream_result`, `budget_upstream_recertification` |
| Upstream voter votes for a proposal | `budget_upstream_voter_vote` |

- It uses a separate connection pool of at most 3 connections. The database login has `default_transaction_read_only = on` and `statement_timeout = 5s`.
- Queries are parameterised and paginated (default 50 rows, max 200), with fixed sort columns.
- If the database can't be reached, the route answers `503` with `code: "external_db_unavailable"`. The CMS itself stays up and its health checks don't depend on this database.

### R4. Chart

- `gateway` and `externalDb` are optional. If one is unset, its views are hidden and its egress rule isn't rendered. If one is half-set (for example a URL without a Secret), the chart refuses to render.
- The production profile refuses a gateway URL whose network doesn't match `runtimeConfig.network`. Preview pairs with the preview gateway, production with mainnet.

## Test cases

1. Each route returns `401` without a session, `403` with an Editor or Publisher session and `200` with an Operator session. The admin navigation lists the views only for Operators.
2. `POST`, `PUT`, `PATCH` and `DELETE` to every route return `405`.
3. A gateway route sends the `project_id` header from the Secret and builds the upstream URL from `gateway.url` plus the documented path only. User input can't change the host or path (for example `../` or an absolute URL in a parameter).
4. A gateway timeout, a `5xx` or a malformed envelope each give `503` with `gateway_unavailable` and no data.
5. List routes pass the page cursor through and never request more than one gateway page per call.
6. Off-chain routes refuse sort columns and page sizes outside the allowlist with `400`.
7. With the database down, off-chain routes give `503 external_db_unavailable`, and `/health/ready` stays `200`.
8. A write attempted through the off-chain pool fails, because the login is read-only.
9. Chart: rendering with `gateway.url` but no `gateway.projectIdSecret`, or with `externalDb` half-set, fails. Rendering with both unset leaves out the egress rules. Production with a preview gateway URL fails.
10. No route or view reads any table that R6 of remove-chain-sync drops (checked against that list in a unit test).

## Out of scope

- Editing, annotating or linking external models from publications. That is a separate spec.
- Any caching layer, search index or export.
- Ekklesia. It joins R3 when its sync exists.

## Ops

- Issue a CMS gateway client key per environment and create `cms-payload-gateway` in `voltaire-preview` and `voltaire`.
- `cms-governance-db-ro` already exists in both namespaces, granting `SELECT` on `budget_upstream_*` only.
- Add `gateway` and `externalDb` to both `PAYLOAD_OPS_VALUES` variables.
