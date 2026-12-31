# Run the public API

`/v1` on `api.1694.io` runs on its own pods, `www-1694-public-api`. Production is the namespace `voltaire`, Preview is
`voltaire-preview`. How it works: [pods](../specs/900-public-api-pods.md), [limits](../specs/902-public-api-limits.md).

## Switch it off

1. In the CMS, set `public-api` to off and publish.
2. Within about 30 seconds `curl -i 'https://api.1694.io/v1?now=1'` answers `404`. The `?now=1` avoids Cloudflare's copy.
3. Cloudflare may answer from its cache for up to an hour. **Caching → Configuration → Purge** ends that now.

If the CMS is down: `kubectl -n voltaire scale deployment/www-1694-public-api --replicas=0`. `/v1` then answers `503`
and the site is not affected. The next deploy starts the pods again.

Switch it on the same way, with the setting on.

## Block one caller

`/v1` already limits each address to 20 requests in 10 seconds. Block a caller that uses many addresses, or one that
calls the app's own routes, which have no limit. `Www1694ApiDirectTrafficHigh` warns about the second.

1. Find it in Cloudflare: **Security → Analytics**, filter on the host `api.1694.io`, and look at the top addresses,
   networks and user agents. Our own counts hold no addresses.
2. Check that it is not ours: the site's pods, Googlebot or a partner.
3. **Security → Security rules → Create rule → Custom rules**, action **Block**, with one of these:

   ```
   (http.host eq "api.1694.io" and ip.src in {192.0.2.10})
   (http.host eq "api.1694.io" and ip.src.asnum eq 64500)
   (http.host eq "api.1694.io" and http.user_agent contains "example-bot")
   ```

4. Name the rule after the reason and the date. To undo, turn the rule off.

Prefer an address over a network: many people can share one network.

## Change the limits

| What | Where | Then |
| --- | --- | --- |
| Requests for each client | `packages/public-api/src/limits.ts` | `pnpm --dir backend openapi`, commit `openapi.json`, merge, deploy |
| Requests at once, time, gateway calls, database connections, cache | `publicApi.limits` in `chart/values.yaml` | Merge, deploy |
| Pods | `publicApi.replicaCount` | Merge, deploy. Each pod adds its own gateway calls and connections |
| The traffic alert | `publicApi.alerts.directTrafficPerSecond` | Merge, deploy |

Read [room in the gateway](../specs/906-public-api-load-test.md#room-in-the-gateway) before you raise
`gatewayConcurrency` or `replicaCount`, and run the load test again.

## Read the counts

In Grafana, **Explore**, with Prometheus:

```
sum by (route, code) (increase(public_api_requests_total{namespace="voltaire"}[1d]))
sum by (route) (rate(public_api_request_seconds_total{namespace="voltaire"}[5m])) / sum by (route) (rate(public_api_requests_total{namespace="voltaire"}[5m]))
sum(rate(traefik_router_requests_total{router=~"httproute-voltaire-www-1694-backend-gw-.+-ep-[a-z0-9]+-1-.+"}[5m]))
```

They give the requests of a day by route and status, the average seconds for each route, and the requests a second
to the app's own routes. What Cloudflare answers from its cache is only in Cloudflare's own analytics. `429` means a client
reached its limit, `503` that a ceiling is full or a source gave no answer.

## Run the load test

It loads Preview only. You need write access to `voltaire-preview` and someone who watches the site for 25 minutes.

1. Check that all nodes are ready, and that Preview, Prometheus and the Preview gateway run. Preview shares nodes with
   production: do not start while a node is down.
2. Check that the CI/CD variable `PREVIEW_PUBLIC_API_ENABLED` is not `false`, that Preview is deployed, and that the
   `public-api` setting is not off there.
3. Start it from the repository, then read the report:

   ```sh
   kubectl apply -k scripts/public-api-load-test
   kubectl -n voltaire-preview wait --for=condition=ready pod -l app=public-api-load-test --timeout=2m
   kubectl -n voltaire-preview logs -f job/public-api-load-test
   ```

4. **Stop at once** with `kubectl delete -k scripts/public-api-load-test` when www.1694.io slows down, a production
   alert fires, or the gateway starts to use its paid provider
   (`sum(rate(cardanoapis_caller_hosted_attempts_total{network="preview"}[5m]))`).
5. The report says PASS, FAIL or NO VERDICT, with each figure. For "not measured", read the figure in Grafana for
   the same minutes. Also look for refused connections, which should give nothing:

   ```sh
   kubectl -n voltaire-preview logs -l cnpg.io/poolerName=www-1694-cnpg-pooler --since=30m --tail=-1 | grep -i 'no more connections'
   ```

6. Remove it: `kubectl delete -k scripts/public-api-load-test`.
7. Copy the report into #906 and into [the results](../specs/906-public-api-load-test.md#results).

Then check the off switch under load. This shorter run sends 4 minutes of load after its 5 quiet minutes:

```sh
kubectl kustomize scripts/public-api-load-test | sed 's/--prometheus=.*/--seconds=240/' | kubectl apply -f -
```

Switch `/v1` off after the first two minutes of load. The report's list of minutes shows the change from `200` and `503` to
`404`. Its verdict does not matter. Remove the test again and switch `/v1` back on.

## Launch

Only after a passed run, and with both [Cloudflare rules](public-api-cloudflare.md) in place.

The chart has `/v1` on, so a deploy starts it. To hold it back until then, publish `public-api` as off in the production
CMS before the deploy.

1. Deploy production.
2. Turn the `public-api` setting on in the production CMS, if it was off.
3. Open the docs page, and call one route of each group. Each line should start with `200`:

   ```sh
   for path in '' /openapi.json /governance-actions /dreps /constitution /analytics/dreps /entities \
     /funding-groups /budget-proposals /treasury /surveys; do
     curl -s -o /dev/null -w "%{http_code} $path\n" "https://api.1694.io/v1$path"; sleep 1
   done
   ```

4. Call it as other people's programs do, each with its own default `User-Agent`. Each should print `200`:

   ```sh
   URL=https://api.1694.io/v1
   curl -s -o /dev/null -w '%{http_code}\n' $URL
   python3 -c "import urllib.request as u; print(u.urlopen('$URL').status)"
   python3 -c "import requests; print(requests.get('$URL').status_code)"
   node -e "fetch('$URL').then((r) => console.log(r.status))"
   ```

   Go, saved as `check.go` and started with `go run check.go`:

   ```go
   package main

   import ("fmt"; "net/http")

   func main() {
   	r, err := http.Get("https://api.1694.io/v1")
   	if err != nil { panic(err) }
   	fmt.Println(r.StatusCode)
   }
   ```

   Java, saved as `Check.java` and started with `java Check.java`:

   ```java
   import java.net.URI;
   import java.net.http.*;

   class Check {
     public static void main(String[] a) throws Exception {
       var request = HttpRequest.newBuilder(URI.create("https://api.1694.io/v1")).build();
       System.out.println(HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.discarding()).statusCode());
     }
   }
   ```

5. Read it from a page on another domain. Open `https://example.com`, and in the browser's console run
   `(await fetch('https://api.1694.io/v1/dreps')).status`. It gives `200`.
6. In Prometheus, `Www1694ApiDirectTrafficUnseen` must not be pending after an hour.

A public announcement needs Darlington's approval of the exact text.
