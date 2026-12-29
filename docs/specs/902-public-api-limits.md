# Limits, caching, the off switch and counts for `/v1` (#902)

Anyone may use `/v1` without a key. Nobody can take it over, and most repeated requests never reach us.

It builds on the pods of [#900](900-public-api-pods.md) and the routes of [#901](901-public-api-contract.md).

## Requirements

- **R1.** One client may send 20 requests in 10 seconds and 5,000 in 24 hours, on all pods together. The part
  that tells clients apart is shared with `/mcp`. The numbers are in one file.
- **R2.** The site's own routes and `/mcp` never answer `429` because of `/v1`.
- **R3.** Over the limit is a `429` with `Retry-After`. Answers say what is left, and other websites can read
  that. A `304` counts. When the counter cannot be read, the answer is a `503`.
- **R4.** Each answer has a public cache time that fits its data, and an `ETag`. An unchanged answer is a `304`.
- **R5.** The same question asked many times at once is read from the source once.
- **R6.** Errors are never cached. Cookies and unknown query parameters make no extra copies.
- **R7.** Cloudflare caches `/v1` for the same time, and does not refuse ordinary scripts there.
- **R8.** The live `public-api` setting turns `/v1` on and off without a deploy. It is off by default.
- **R9.** Requests, status codes and time are counted for each route.
- **R10.** No address, IP or input is in a log or a count.

## The limit

- **Numbers:** `packages/public-api/src/limits.ts`. The generated reference states them, and the docs page can
  import the same file.
- **A client** is the address Cloudflare saw, whatever the request claims. For IPv6 it is the /64 network.
  `PUBLIC_API_TRUSTED_PROXIES` lists the hops to trust. The chart gives it the value `/mcp` uses.
- **Windows** start with the first request. A request that the short window refuses costs nothing of the day.
- **Headers:** `RateLimit-Policy` and `RateLimit`, as the IETF draft writes them. A `429` from the short window
  lists only that window.
- **Without those headers:** a preflight, an answer while `/v1` is off, and a `503` because the counter failed.
  None of them was counted.
- **An answer from Cloudflare** did not count. It repeats the `RateLimit` of the request that first fetched it,
  because Cloudflare stores the headers too. The reference says so.
- **Where it is counted:** a small Redis for these pods only. The app's Redis holds sessions and jobs, and
  refuses the app's writes when it is full, so counts that live for a day must not be able to fill it. This one
  has a fixed size and drops the counts that end soonest. A restart of it begins every count again, and
  `/v1` answers `503` for those seconds.
- **What is kept:** a keyed hash of the address, until the window ends.

## Caching

| Answer | Time |
| --- | --- |
| A list, or an action that is not finished | 1 minute |
| An action that is enacted, expired or dropped, with final votes and its document read | 1 hour |
| `/v1` and `/v1/openapi.json` | 5 minutes |
| Any error | Never |

A route sets its time with `cacheSeconds`, and a longer one for data that no longer changes with `final`. Routes
about epochs use the same field for closed epochs.

- Each pod keeps its answers in 16 MiB of memory for that time. `max-age` is the time that is left, so a copy of a
  copy is never older than the table says.
- Two pods can each read the source once for the same question.
- The `ETag` leaves out `freshness.updatedAt`. That moves with every block, so nothing would ever be unchanged. The epoch is
  in it, so a copy that a `304` confirmed has an `updatedAt` from the same epoch.
- A query parameter the route does not know changes nothing in the answer. Cloudflare must not keep that answer:
  it is `private`.
- `fetch` adds `Cache-Control: no-cache` when a script sends `If-None-Match`. It is ignored, or no script would
  ever get a `304`.

The two Cloudflare rules are in the [runbook](../runbooks/public-api-cloudflare.md).

## The off switch

`public-api` in the CMS, beside `mcp-server`. While it is off every `/v1` route answers `404`, and the health
checks still work. `publicApi.switchedOn` in the chart is the value without a published setting.

The pods have no way to the CMS. They read the setting that the app's pods stored in the database, at most every
15 seconds, and keep the last value while the database does not answer. So a change arrives within about 30
seconds. Answers that Cloudflare or a visitor already has stay there until their time ends, an hour at most;
purge Cloudflare to end it sooner.

## Counts

Each pod counts in memory and shows the result at `/metrics`, which Prometheus reads. The API host does not serve
that path. `/mcp` counts in Redis; here that would miss the requests that fail because of Redis.

- `public_api_requests_total{route, code}`: `code` is `aborted` when the visitor left before the answer.
- `public_api_request_seconds_total{route}`

`route` is a path from the definitions, or `unknown`. Add the pods up: `sum by (route, code) (increase(…[1d]))`.

What Cloudflare answers is not in these counts. The log of an unexpected error has its type and place, without
its message, because a message can quote the input.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R3, R10 | `backend/src/public-api/limiter.spec.ts` (two pods and Redis) |
| R1 for `/mcp` | `backend/src/mcp/mcp-limits.spec.ts` |
| R2 | `backend/src/public-api/public-api.module.spec.ts`, `ci/tests/chart-public-api.test.py` |
| R3, R6, R8, R9, R10 | `backend/src/public-api/public-api.http.spec.ts` |
| R4, R5, R6 | `backend/src/public-api/governance-actions.http.spec.ts` |
| R7 | The checks in the [runbook](../runbooks/public-api-cloudflare.md) |
| R8 | `backend/src/public-api/live-switch.spec.ts`, `ci/tests/chart-public-api.test.py` |
