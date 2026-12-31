# The public API on its own pods (#900)

Other people's apps call `/v1` on the API host. Heavy use of `/v1` must not take pods, database
connections, memory or gateway capacity from 1694.io. The limits come from separation, so the site's own
routes get no new limits.

The routes and what they promise are in [#901](901-public-api-contract.md). The limit for each visitor,
caching, the live off switch and the counts are in [#902](902-public-api-limits.md). #906 has the load test and
the launch.

## Requirements

- **R1.** `/v1` on the API host reaches only the public pods. Every other path reaches only the app
  backend, which has no `/v1` route.
- **R2.** The public pods run the backend image from their own entry point, `src/public-api/main.js`. It
  loads the `/v1` controllers and what they read. It has no sign-in, no writes and no webhooks.
- **R3.** The pods have CPU and memory limits, their own small database pool and pooler, a cap on
  simultaneous outbound calls, a cap on simultaneous requests and a time limit per request. A full
  ceiling answers `503` with `Retry-After`. A wait is always limited in length and in time.
- **R4.** The database role can only read, and only the tables listed in the code.
- **R5.** The public pods do not use the app's Redis. They count requests in a small one of their own. Upstream
  answers are cached in memory, up to a fixed size.
- **R6.** The public pods run no migrations. They wait until the schema and their read access are ready.
- **R7.** Any website may call `/v1` with `GET`, `HEAD` or `OPTIONS`, never with cookies.
- **R8.** Gateway credentials stay on the server: no answer or error contains them.
- **R9.** The chart renders with the public API on and off. Off adds no public resource.
- **R10.** The crawler guard also covers `/v1`, whose longer path would otherwise pass it by.

## Ceilings

| Ceiling | Value | Setting | When full |
| --- | --- | --- | --- |
| Pods | 2 | `publicApi.replicaCount` | |
| CPU, memory for each pod | 500m, 512Mi | `publicApi.resources` | The request cap or time limit answers |
| Requests at once, each pod | 200. Many can wait for the same read | `publicApi.limits.maxRequests` | `503` at once |
| Time for each request | 10 s | `publicApi.limits.requestTimeoutMs` | `503` |
| Outbound calls at once, each pod | 1, so the site keeps most of [the gateway's slots](906-public-api-load-test.md#room-in-the-gateway) | `publicApi.limits.gatewayConcurrency` | Waits up to 2 s with at most 32 others, then `503` |
| Database connections, each pod | 4 | `publicApi.limits.databasePoolSize` | Waits up to 2 s, then `503` |
| Connections to PostgreSQL, all pods | 5 | `publicApi.pooler.poolSize` | The pooler refuses after 5 s |
| Connections of the role | twice the pooler's, for a rolling update | in the chart | PostgreSQL refuses |
| Query time | 10 s | in the chart | The pooler stops the query |
| Cached upstream answers, each pod | 64 MiB | `publicApi.limits.cacheMaxBytes` | The least recently used go |

A short wait for a gateway slot is needed because one record takes several gateway calls.
An answer cut off by the time limit may leave work behind. That work still holds its gateway slot or
connection, and the limits on gateway calls and queries end it.

A source that gives no answer also ends in `503` with `Retry-After`, whichever client reports it. The
pooler has the same down alert (`CNPGPoolerDown`) and log export as the app's.

## Database access

CloudNativePG creates the login role `public_api` with a password that Helm makes once and keeps, like the
Redis password. The role owns nothing and inherits nothing.

`backend/src/public-api/database-access.ts` lists the tables it may read, and the columns of tables that also hold
something private. A Job with the owner's credentials
runs on each deploy. It waits for the migrations and the role, then removes all access and grants the
list again in one transaction. A new table stays unreadable until someone adds it to the list. The Job is
separate from the backend's migrations, so a problem with the role cannot stop the app from starting.
The deploy job does wait for the public pods. When they never become ready it fails after 10 minutes,
with the app already updated: read the log of the `www-1694-public-api-grants-<revision>` Job first.

The public pods never hold the owner's credentials. Their init container reads the list of applied
migrations as `public_api` and waits until none is missing and every listed table is readable.

## Switching it on

`publicApi.enabled` and `publicApi.switchedOn` are on in the chart, so a deploy starts the pods and `/v1` answers.
A published live `public-api` setting wins over `switchedOn`, and turns `/v1` off without a deploy
([#902](902-public-api-limits.md#the-off-switch)). To remove the pods, set `publicApi.enabled: false`, or the CI/CD
variable `PREVIEW_PUBLIC_API_ENABLED=false` on Preview, and deploy. Without the pods `/v1`
falls through to the app backend and also answers 404. The role stays in PostgreSQL and nothing uses it.

## Test cases

| Requirement | Test |
| --- | --- |
| R1 | `ci/tests/chart-public-api.test.py`, `backend/src/public-api/public-api.module.spec.ts` |
| R2 | `backend/src/public-api/public-api.module.spec.ts` |
| R3 | `backend/src/public-api/public-api.http.spec.ts`, `backend/src/public-api/public-api.ceilings.sql.spec.ts`, `packages/http-client/src/outbound-gate.spec.ts`, `ci/tests/chart-public-api.test.py` |
| R4, R6 | `backend/src/public-api/database-access.sql.spec.ts`, `ci/tests/chart-public-api.test.py` |
| R5 | `packages/http-client/src/http-client.spec.ts`, `backend/src/public-api/public-api.module.spec.ts` |
| R7, R8 | `backend/src/public-api/public-api.http.spec.ts` |
| R9, R10 | `ci/tests/chart-public-api.test.py` |

## Checks on Preview once it is on

1. Turn the `public-api` setting on. `curl -i https://preview-api.1694.io/v1` answers 200 with `Access-Control-Allow-Origin: *`.
2. `/healthz/live` on the same host still comes from the app backend.
3. Scale `www-1694-public-api` to 0. `/v1` fails and the site works as before. Scale it back.

The site's speed while every public ceiling is full is measured with the
[load test](906-public-api-load-test.md).
