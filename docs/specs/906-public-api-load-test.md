# Load test and launch of `/v1` (#906)

Before anyone hears about the public API, we show that heavy use of it does not slow 1694.io. The chart has
`/v1` on by default, so a deploy starts it before a run on Preview has passed. Until then, a published `public-api`
setting keeps it off. The steps are in the [runbook](../runbooks/public-api.md).

## Requirements

- **R1.** The test measures the site first, then again while `/v1` gets more than its pods can take, for 15 minutes.
- **R2.** The load comes from many addresses and asks for many different pages, so neither the client limit nor the
  cache hides the problem.
- **R3.** The site passes only within the pass mark below. A figure that could not be measured is never a pass.
- **R4.** The test refuses to load production.
- **R5.** The public API leaves room for the site in the Cardano gateway.
- **R6.** An alert fires on unusual traffic to the app's own routes on the API host, which have no limit.
- **R7.** A runbook says how to switch the API off, block one caller, change the limits and read the counts.

## The load

| | |
| --- | --- |
| Rate | 300 requests a second, started on time however slow the answers are |
| Length | 5 minutes of the site alone, then 15 minutes of load |
| Callers | 1,000 made-up addresses from `198.18.0.0/15`, the range reserved for load tests |
| Pages | Lists, records, votes and treasury totals, with changing sizes, pages and periods |
| Path | From a pod in the cluster straight to the public pods. Traefik is left out, because production shares it |
| The site | 3 requests a second, in both parts, over five pages and four API routes that Cloudflare does not cache |

## The pass mark

| Figure | Passes when |
| --- | --- |
| Site p95, for pages and for API routes | At most 20% or 100 ms slower than before the load, whichever is greater |
| Site errors | Under 0.5%. Anything but a `200` is an error |
| Database connections | At most 90% of PostgreSQL's maximum and of the app pooler's, so none is refused |
| The app's Redis memory | At most 10% more than before |
| Cardano gateway errors | A share at most 0.5 points higher than before |

A run counts only when it was an overload: the load reached at least 95% of its rate, at least 1% of it was refused or
timed out and at least 1% got a `200`, under 1% met the client limit, `/v1` was on, the site was healthy before, and the generator itself kept up.
Otherwise the result is "no verdict".

## Room in the gateway

One gateway pod reads three single records, three lists and two histories at once, for all its callers. More calls
wait half a second to two seconds and then fail. Preview has one gateway pod and production two.

The cap in #900 was four calls for each public pod, so eight in total. That could fill every slot for lists on
Preview and in production. It is now one for each pod, so two in total. On Preview two history reads can still fill the
two history slots for a moment. In production they are half of them. The load test shows whether the site notices.

More slots in the gateway come first if `/v1` turns out too slow with this cap.

## The alert

`Www1694ApiDirectTrafficHigh` warns when `api.1694.io` gets more than 50 requests a second outside `/v1` for 10
minutes (`publicApi.alerts.directTrafficPerSecond`). The site's own calls count too. **50 is a guess:** no history was
readable when it was set. Compare it with a normal week and change it.

It reads Traefik's count for the second rule of the backend `HTTPRoute`. If that router ever gets another name the
alert would be silent, so `Www1694ApiDirectTrafficUnseen` warns when the count is missing for an hour. Both exist only
where the public API is on.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R2, R3, R4 | `scripts/public-api-load-test/load-test.test.mjs`, then the run on Preview |
| R5 | `ci/tests/chart-public-api.test.py`, then the run on Preview |
| R6 | `ci/tests/chart-public-api.test.py`, which runs the alerts with `promtool` |
| R7 | Someone who did not build it follows the runbook |

## Results

None yet. Preview and Prometheus were off on 30 December 2026. Record each run here and in #906.
