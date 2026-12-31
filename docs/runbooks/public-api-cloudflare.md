# Cloudflare rules for `/v1`

Two rules on the `1694.io` zone, for `/v1` on `api.1694.io` and `preview-api.1694.io` only (#902). Every other
path keeps its behaviour. Both fit the Free plan. They need someone who can edit the zone.

Both rules use this expression:

```
(http.host in {"api.1694.io" "preview-api.1694.io"} and (http.request.uri.path eq "/v1" or starts_with(http.request.uri.path, "/v1/")))
```

## 1. Let ordinary scripts in

On 29 December 2026 Python's built-in client got a `403` with error 1010 on both hosts. That error points to the
Browser Integrity Check. First confirm it: **Security → Events**, filter on the host, and look at the service that
blocked the request. If it is another one, stop here and change that one for `/v1` instead.

**Rules → Configuration Rules → Create rule**

| Field | Value |
| --- | --- |
| Name | `/v1: no Browser Integrity Check` |
| Expression | The one above |
| Browser Integrity Check | Off |

Leave every other setting alone.

## 2. Cache the answers

**Caching → Cache Rules → Create rule**

| Field | Value |
| --- | --- |
| Name | `/v1: as the API says` |
| Expression | The one above |
| Cache eligibility | Eligible for cache |
| Edge TTL | Use the cache-control header if present, bypass cache if not |
| Browser TTL | Respect origin |

Add no status code TTL and no custom cache key. The API marks errors `no-store`, and answers to a query it does
not know `private`.

## Check

Once `/v1` is on, on each host:

```sh
python3 -c "import urllib.request as u; print(u.urlopen('https://api.1694.io/v1').status)"   # 200
curl -sI https://api.1694.io/v1 | grep -iE '^(cf-cache-status|cache-control|etag)'            # MISS, then HIT
curl -sI 'https://api.1694.io/v1?x=1' | grep -i '^cf-cache-status'                             # never HIT
curl -sI https://api.1694.io/v1/nothing | grep -iE '^(HTTP|cf-cache-status|cache-control)'     # 404, no-store
curl -sI https://api.1694.io/healthz/live | grep -i '^cf-cache-status'                         # DYNAMIC, as before
```

While `/v1` is off the first line gives a `404` instead of the `403`, which also shows that the first rule works.
Then remove the line about `User-Agent` in `backend/src/public-api/openapi.ts` and run `pnpm openapi`.

## After switching `/v1` off

Cloudflare may still answer from its cache for up to an hour. **Caching → Configuration → Purge** ends it now.

## Undo

Turn a rule off. Without the first, some scripts are refused again. Without the second, every request reaches the
pods, and their limits still hold.
