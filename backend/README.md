## Responses and reactions (#342)

Writes to `/comments/:parentId/:parentEntity/add` and `/reactions/add|remove`
require the cookie session. Body `voter`, `rootEntity` and `rootEntityId` do not
select the author or note. Reads use the same live audience lookup as notes;
hidden/missing parents are 404, and only-you notes have no interactions.

`GET /comments/:parentId/:parentEntity?offset=0&limit=10` returns
`{comments,total,nextOffset}`. The limit is 1–50 top-level responses; total
includes replies. Replies are flattened without rewriting historical rows.
Legacy embedded note arrays remain complete for existing callers. Remove with
`POST /comments/:parentId/:parentEntity/remove` and `{id: responseId}`;
text-and-voter removal is no longer supported. The exported frontend removal
helper sends this id contract; the Remove control is part of #348. `GET /reactions/:parentId/:parentEntity`
returns the readable target's current reaction rows.

Markdown stays exact source. The response ceiling is 50,000 UTF-16 code units
(413 above it); JSON and URL-encoded bodies on comments/reactions are limited to
256 KiB. Other routes retain 50 MiB. Rolling quotas are shared in PostgreSQL by
stake key: 10 response adds and 60 reaction mutations per minute (429 above it).
Apply `1796156000000-InteractionRateLimits` before starting this revision; its
hourly cleanup removes expired quota rows. Roll back application code before
rolling the migration down. No new runtime environment variable is needed.

Response uploads use the #343 guarded upload model: on add, only the writer's own
pending `response` uploads for that note, referenced by their issued address in
the Markdown, are tied once to the new response. The add answer and every page
return `attachments` (ids) and `uploads` (receipts). Removing a response deletes
its tied uploads with it; #343 queues the stored objects for deletion. External
image syntax is never fetched by this API.

For isolated acceptance tests set `INTERACTIONS_TEST_DATABASE_URL` to a disposable
PostgreSQL database, then run `pnpm test src/interactions --maxWorkers=2`.
The suite creates and drops its own schema. Never point it at a live database.

## Note deletion

`DELETE /notes/:id` is owner-only and returns 204. Callers must confirm the
permanent deletion with the owner before sending it; Cancel sends no request.
Unauthorized, signed-out and missing notes all get the same unavailable 404.
Apply `1796160000000-NoteDeletionIntegrity` before deploying this backend version:
new note/response/reaction notifications require its provenance column/function.
Files currently live in PostgreSQL bytea, so bytes and rows commit together.
RustFS storage and the confirmation UI remain their separate tickets.

Run `NOTES_DELETE_TEST_DATABASE_URL=postgres://... pnpm test --maxWorkers=6`
against a **disposable local database** (CI also accepts `QUOTA_TEST_DB_URL`).
The suite creates/drops its own random schema. It exercises real JWT cookies,
PostgreSQL transactions, migration up/down, recursive deletion, rollback,
attachment serving and concurrent child insertion. See the
[contract and rollout limitations](../docs/specs/note-hard-delete.md), including
historical notifications that cannot be safely attributed to a note. Do not mark
this rollout accepted until that historical-data policy is resolved.

## ADA Handle transport

The internal `HandleModule` uses only the [documented Handle API](https://api.handle.me/openapi.json) for `CARDANO_NETWORK` (`mainnet` or `preview`). It exposes rate-limited `POST /handles/lookup` (up to 100 addresses or DRep IDs, 1.5 s snapshot with `pending`) and `GET /handles/resolve/:name`, does not store results outside the Redis cache, and does not enable UI lookups. Callers must treat `unavailable` as pending or failed, never as a cacheable miss. Only a provider `404` is a transport-level `not_found`; downstream resolvers still verify ownership and handle type.

- `ADA_HANDLE_ENABLED` defaults to off. To stop outbound requests, set it to `false` and redeploy that network. It pairs with the website's `NEXT_PUBLIC_ADA_HANDLE_ENABLED`; follow the [rollout and rollback runbook](../docs/runbooks/ada-handles-rollout.md).
- `ADA_HANDLE_TRUSTED_PROXIES` lists the deployment-owned ingress IPs/CIDRs (comma-separated, validated at boot) whose `X-Forwarded-For` is trusted for the 60 requests/minute per-client limit on the public routes. Leave it unset only when clients connect directly; behind a proxy all clients would share one quota.
- `ADA_HANDLE_REQUESTS_PER_SECOND` defaults to `4`, accepts `1`–`4`, and must be the same on all replicas for a network. They must use the same Redis primary and database. Do not evict, flush, or reset the short-lived `ada-handle:{network}:*` coordination keys while enabled; disable the client first when changing Redis or the quota. It fails closed if Redis cannot admit a request.
- The network queue bounds waiting to 750 ms; HTTP has a separate 750 ms timeout, including reading the body. `202` and `429` defer subsequent calls across replicas using `Retry-After` or a five-second fallback. They are never treated as misses or retried inline.
- Active replicas emit one `ada_handle_client` event per minute with outcome deltas. Sum outcome counts by network across replicas. No identifier, viewer metadata, response body, or request URL is logged.
- To verify admission against real Redis, start a disposable local instance and run `ADA_HANDLE_TEST_REDIS_PORT=<port> pnpm test src/handles` from `backend/`.

## Cookie sessions

Set `AUTH_ALLOWED_ORIGINS` in the backend runtime environment to a comma-separated
list of exact website origins, without trailing slashes or wildcards. Startup fails
when it is missing or invalid. Preview uses `https://preview.1694.io`; production
uses `https://1694.io,https://www.1694.io`. Include only hosts serving this frontend.
Every POST, PUT, PATCH and DELETE requires an allowed `Origin`, including non-browser
clients. The exceptions are the webhooks, which bring their own secret, and `/mcp`, which
accepts a request without an `Origin` and never reads a session. CORS permits credentials only for the same list.

`POST /auth/login` sets the host-only `__Host-session1694` cookie (`HttpOnly`,
`Secure`, `SameSite=Lax`, `Path=/`); its lifetime matches the JWT: 14 days only when `POST /auth/login` receives
`rememberMe: true`, or 24 hours when false/omitted. Non-boolean preferences are
rejected; clients cannot select a duration.
The body contains user/session metadata, never the token. `GET /auth/session`
returns `{ stakeKey, loginMethod, expiresAt }`, with an ISO expiry, for a valid
cookie, 204 when the request carries no session cookie, and 401 when the cookie
is expired or not valid; `POST /auth/logout` clears it. Session responses must not be cached.
The former `Authorization-1694` header is no longer accepted.

Frontend and API must use the same scheme and registrable domain: Preview uses
`preview.1694.io` / `preview-api.1694.io`, production uses `1694.io` /
`api.1694.io`. Locally use `localhost` for both ports, with
`AUTH_ALLOWED_ORIGINS=http://localhost:3000`. Modern browsers exempt localhost from
the Secure-cookie HTTPS restriction; do not mix localhost and 127.0.0.1. Use local
HTTPS if a target browser rejects Secure cookies on localhost. Secure is never
disabled by environment or request headers.

Before deploying, add `AUTH_ALLOWED_ORIGINS` to each environment's backend env file.
After the manual website deployment, sign in, create a note or reaction, reload,
check `/auth/session`, and sign out. Confirm the cookie is HttpOnly in browser
tools and that neither local nor session storage contains `loginToken1694`.
Existing local tokens are deleted on frontend initialization; existing sessions
need a fresh sign-in. GovTool credentials are handled separately by #360.

## Governance Outlook metrics

`GET /misc/metrics` keeps the existing six metrics and adds `votingPower`,
`liveProposals`, `treasury`, `epoch`, `updatedAt` and `chainEpoch`.
Amounts are full ada numbers. The split is alias-deduplicated; legacy
`totalVotingPower` retains its original scope, so use `votingPower.total` for
its bar. Null freshness or treasury values mean unknown, never current or zero.

`KOIOS_TREASURY_URL` is optional and must be the HTTPS native Koios API base for
the same network as the configured Cardano gateway (`src/koios`). Unset leaves treasury unavailable.
The balance is requested at `chainEpoch`; no gateway credentials go to Koios.
Responses are cached and concurrent requests coalesced for 60 seconds.

See the [contract and rollout checks](../docs/specs/governance-outlook-metrics.md).
To run SQL and HTTP integration tests, point `METRICS_TEST_DATABASE_URL` at a
local disposable PostgreSQL database and run `pnpm test --maxWorkers=6`.
Fixtures are session-local temporary tables. Never use production for local tests.

> Runtime: Node 26.13.1 LTS, pnpm 12.21.0 (`pnpm install --frozen-lockfile`). Request validation: Zod, see [backend request validation](../docs/specs/backend-request-validation.md). See [release 2 dependency/rollout notes](../docs/dependency-upgrades-2.0.md). `pnpm typecheck` checks application, unit/integration tests and scripts; `pnpm test --maxWorkers=6` runs the Vitest unit suite.

<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="200" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://coveralls.io/github/nestjs/nest?branch=master" target="_blank"><img src="https://coveralls.io/repos/github/nestjs/nest/badge.svg?branch=master#9" alt="Coverage" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Installation

```bash
$ pnpm install
```

## Running the app

```bash
# development
$ pnpm run start

# watch mode
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

## Test

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://kamilmysliwiec.com)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](LICENSE).

## Committee epoch snapshots

`COMMITTEE_SNAPSHOT_NETWORK=preview|mainnet` turns on committee reads from the
gateway. Mainnet also needs `COMMITTEE_EPOCH_SEMANTICS=closing_epoch`. While they
are unset, the tally and an action's committee votes use the members kept in code
on Mainnet and have no committee elsewhere. See the
[committee epoch state](../docs/specs/committee-epoch-state.md#direct-gateway-reads-5-december-2026).

Site claim SQL tests require a disposable PostgreSQL URL in
`TIMELINE_TEST_DATABASE_URL` (or `METRICS_TEST_DATABASE_URL`; CI reuses
`QUOTA_TEST_DB_URL`). Both packages exercise the same claim transaction.
Historical import is operator-only: see the
[site-event recovery runbook](../docs/implementation/446-site-event-recovery.md).

## Note and response files

Guarded files use a private RustFS bucket and are always served through the API.
See the [upload contract, configuration and operator runbook](../docs/implementation/343-guarded-uploads.md).
The profile IPFS workflow is unchanged.

## Governance action list

`GET /governance-actions` is the public on-chain list. `q` searches the title,
CIP-129 id and transaction hash as a literal, case-insensitive substring. `type`
uses the seven public hyphenated slugs; `status` is `voting`, `ratified`, `enacted`,
`expired` or `dropped`. An action that expired stays `expired` after the chain
removes it; `dropped` is one removed for another reason. `sort` is `newest`
(default), `oldest`, `ending` or `withdrawal`. `page` defaults to 1 and
`pageSize` to 10 (maximum 100). Invalid known values return the shared
validation error. Unknown keys are stripped.

The response is `{data,totalItems,currentPage,itemsPerPage,totalPages,updatedAt,
epoch,chainEpoch,stale}`. Exact amounts are `withdrawalTotalLovelace` decimal
strings, not floating-point ada. Status and voting-expiry dates come from stored
provider epoch boundaries; unavailable future dates remain null. Group and cycle
are `{slug,name}` and `{slug,label}`; `isMandate` is a boolean only for a unique
curated association. No link or ambiguous links return all three as null.

Freshness comes only from the last successful full proposals sync, never row
write times or backfill. `stale` is true beyond two epochs, false through two,
and null when provenance is unknown/inconsistent. Clients must not render null
as fresh. With no observed chain epoch, explicit terminal facts still apply;
non-terminal actions retain the legacy voting fallback. `GET /proposals?query=`
and detail/votes routes are unchanged. Apply the existing #412 and #369
migrations before running this version; no new migration or environment is added.

See the [contract and verification record](../docs/implementation/413-governance-actions-list.md).
Run the new SQL/HTTP tests with `GOVERNANCE_ACTIONS_TEST_DATABASE_URL` (or
`METRICS_TEST_DATABASE_URL`) set to a disposable local PostgreSQL database and
`pnpm test src/governance-actions --maxWorkers=6`. Fixtures use session-local
temporary tables and never modify a shared dataset.

The retained `test/governance-actions.e2e-spec.ts` also checks the registered
AppModule route and real legacy search against a separately migrated disposable
whole-app database. Use the existing e2e service variables and fixture URLs, a
local Redis, and disposable JWT/session-encryption keys. Its chain-tip response
is a fixture; it is not live chain acceptance. Match the require-based TypeORM
entity loader when adding whole-app repository-backed assertions.

### Constitution version history

`GET /constitution` returns `{ network, ledgerStatus, inForceVersionId,
ledgerConstitution, versions }`. `versions` contains every indexed
`new_constitution` action newest first, followed by the network's Conway genesis
Interim Constitution. `leftForceEpoch` is inclusive. A missing optional script,
a missing indexed anchor, and the Interim's lack of a governance action use
`null`. Anchor URLs are raw on-chain metadata: this route does not follow them
(the text job below does).

The queue saves the Blockfrost-compatible `governance_description` unchanged;
the document anchor and optional script are in `NewConstitution.contents[1]`,
not in the proposal's rationale metadata. The Interim constants come from the
[official network configurations](https://book.world.dev.cardano.org/environments.html).
Mainnet enters Conway at epoch 507 and Preview at 646. Only mainnet uses the
friendly action aliases in spec 13 §12.1.

The chain gateway (or direct Blockfrost host) selects the network. The backend
calls the corresponding Koios Ogmios `queryLedgerState/constitution` with a
bounded timeout and a short per-network cache. No new secret or migration is
needed. `unavailable` means no usable ledger response; `unmatched` means the
ledger responded but its document and guardrails script did not both match a
known effective or pending version. Neither case marks a version in force. `unknown` is used when an
indexed enactment is not known to have been replaced and the ledger does not
confirm it is current. Do not select the newest enacted row as a fallback.

### Constitution texts

`GET /constitution/versions/:id` returns one version from `GET /constitution`
(an unknown ID is a 404) with `textCheck` (`match`, `mismatch` or
`unreachable`, as governance action anchors), `textSource` (the host the kept
text was fetched from) and `text`: `{ title, parts }`, each part
`{ slug, label, title, sections }` and each section `{ slug, title, blocks }`.
Blocks are `heading` (`level` 1 is the first level below a section),
`paragraph`, `item` (`marker` as written, `depth`) and `row` (`header`,
`cells`), as plain English text. A part's text before its first section is a
section with a `null` title and the slug `<part>-intro`. Slugs come from the
part name and section number (`article-ii-section-1`, `appendix-i-2-1`), so
the same section keeps its slug across versions. The texts use two heading
styles, and the Interim mixes them, so a part is found by its name (Preamble,
Defined terms, Introductory notes, Article, Appendix) at whatever level.

The route only reads the `constitution_texts` table (one row per anchor hash).
Each kept text is parsed once per process and fetch: a match is then served from
memory without a query, a mismatch is parsed again only when the job stores new
bytes, and concurrent readers of one anchor share one read. The
`constitution-texts` job in the queue backend runs every minute: it records every
anchor of an indexed `new_constitution` action plus the Interim, then fetches
up to five that are due through `MetadataFetcher` (`ipfs://` through
`IPFS_GATEWAY_URL`, with its address, size, redirect and time limits),
checks blake2b-256 against the anchor hash and stores the bytes. A `match` is
final and is never fetched again. `unreachable` and `mismatch` are retried with
backoff from one minute, doubling to six hours; a mismatch keeps its bytes so
the page can show the text under its danger notice, and a later failure does
not discard them. Runs on several replicas share the work through a
`FOR UPDATE SKIP LOCKED` lease. Text that is not UTF-8 is checked and kept but
returned with `text: null`. Each failed fetch is logged with its anchor hash.

The five mainnet texts are test fixtures in `src/constitution/fixtures/`,
byte-exact; never reformat them (they are excluded from Prettier and from line
ending conversion), because the tests check their hashes against the chain.

Run `pnpm test src/constitution` and `pnpm test:e2e test/constitution.e2e-spec.ts`.
`src/constitution/constitution-texts.sql.spec.ts` needs
`CONSTITUTION_TEST_DATABASE_URL` (a Postgres it can create a schema in).

### Compare constitution versions

`GET /constitution/compare?from=<id>&to=<id>` takes the exact version `id`
values from `GET /constitution`, in the chosen order. Missing or repeated query
values are a `400`; unknown versions are a `404`.

Every successful response includes `from` and `to` (version metadata, anchor,
`textCheck` and `textSource`), `counts`, `changeCount`, `sections`, `unavailable`
(the sides without readable text), and `state`:

- `compared`: sections in destination order with source-only removals placed
  after their paired predecessor. Each has a part and heading, a kind, and
  `was` for a move or `wordingNowIn` for a merged removal. A changed-and-moved
  section carries both flags but counts once, under `moved`, as in the
  approved prototype.
- `same_version`, `no_differences`, or `unavailable`: no sections or changes.
  The version anchors and checks let the reader show the hashes, missing
  version and original source without another lookup.

Blocks include their before/after structure for side-by-side rendering and
plain `equal`, `added` and `removed` text runs for inline rendering. Contiguous
changed runs share a one-based `changeNumber`; a whole added or removed section
is one change. A move without a wording change appears in the section list but
is not a text navigation stop.

Only pairs with two verified, readable texts are persisted in
`constitution_comparisons`, keyed by the two anchor hashes in order and the
comparer version, with no expiry. Raise `COMPARER_VERSION` in
`src/constitution/constitution-comparison.ts` whenever the output changes, so
stored pairs are computed again. A transaction lock prevents concurrent
requests from recomputing the same pair. Mismatched text is marked and
compared but never persisted as a comparison. This endpoint never fetches
document text. Inputs outside the comparison's bounded work budget return
`422` rather than monopolize the API. The API process remembers each
comparison outcome, including a `422`, for as long as it keeps both parsed
texts, so a repeated request costs no comparison work.

## Footer community feedback (#688)

For managed deployments, configure these protected GitLab CI/CD variables
separately for the `preview` and `production` environment scopes:

- `COMMUNITY_FEEDBACK_ENABLED`: `true` to enable on the next deployment; `false`
  and a deployment roll back intake without dropping receipts.
- `COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID`: the environment's numeric bot user ID.
- `COMMUNITY_FEEDBACK_GITLAB_TOKEN`: the bot's project-scoped API token (masked
  and hidden). Do not use a personal access token or set a wildcard value.

The protected deployment job uses the canonical `voltaire/www.1694.io` issue
tracker and passes the values only into the backend Helm Secret. The backend's
migration init container must succeed before the API starts. Verify trusted
proxy addresses before turning on production intake. Preview and Mainnet use
separate databases and bot identities, so their confirmed counts stay separate
even when they share the issue tracker. For a smoke test that will delete the
GitLab issue, use a disposable database: deleting an issue linked to a confirmed
receipt in either deployed environment will make that environment's counts stale
or unavailable. Keep each bot's identity when rotating its token so pending
receipts can still be reconciled.

A receipt in `checking` may represent an accepted write. Do not delete the row,
remove its first-line GitLab marker or retry the GitLab write by hand. Status
checks and metric refreshes look up that marker on the configured bot’s issues;
if it cannot be found, the receipt remains uncertain. Roll back by disabling
intake, not by dropping the receipt table. Only confirmed receipts contribute to
public totals. If a previously confirmed issue cannot be read, the last complete
snapshot is stale rather than silently dropping the issue. Private follow-up is
not collected by this feature.
