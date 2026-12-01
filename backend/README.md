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

## Cookie sessions

Set `AUTH_ALLOWED_ORIGINS` in the backend runtime environment to a comma-separated
list of exact website origins, without trailing slashes or wildcards. Startup fails
when it is missing or invalid. Preview uses `https://preview.1694.io`; production
uses `https://1694.io,https://www.1694.io`. Include only hosts serving this frontend.
Every POST, PUT, PATCH and DELETE requires an allowed `Origin`, including non-browser
clients. CORS permits credentials only for the same list.

`POST /auth/login` sets the host-only `__Host-session1694` cookie (`HttpOnly`,
`Secure`, `SameSite=Lax`, `Path=/`); its lifetime matches the JWT: 14 days only when `POST /auth/login` receives
`rememberMe: true`, or 24 hours when false/omitted. Non-boolean preferences are
rejected; clients cannot select a duration.
The body contains user/session metadata, never the token. `GET /auth/session`
requires the cookie and returns `{ stakeKey, loginMethod, expiresAt }`, with an ISO
expiry; `POST /auth/logout` clears it. Session responses must not be cached.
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

Disabled by default. `COMMITTEE_SNAPSHOT_NETWORK=preview|mainnet` selects the
network for the internal ingestion boundary and API reads. Mainnet reads also
require `COMMITTEE_EPOCH_SEMANTICS=closing_epoch` after human sign-off. No
historical producer or automatic backfill is available yet. Do not enable these
settings from current-only API responses. See the [source and rollout gates](../docs/implementation/320-governance-tallies.md#committee-epoch-integration-440-blocked-draft).

Site claim SQL tests require a disposable PostgreSQL URL in
`TIMELINE_TEST_DATABASE_URL` (or `METRICS_TEST_DATABASE_URL`; CI reuses
`QUOTA_TEST_DB_URL`). Both packages exercise the same claim transaction.
Historical import is operator-only: see the
[site-event recovery runbook](../docs/implementation/446-site-event-recovery.md).

## Note and response files

Guarded files use a private RustFS bucket and are always served through the API.
See the [upload contract, configuration and operator runbook](../docs/implementation/343-guarded-uploads.md).
The profile IPFS workflow is unchanged.
