# Frontend asset incident and deployment checks

The frontend image contains only its own `.next/static` files. During a rolling
update, HTML from one build can be served alongside requests routed to a pod
running another build. A readiness probe only establishes that the process is
responding; it does not establish cross-build asset availability. A cached 404
can persist after the correct file becomes available. This is a possible cause
of the December 2026 incident, not a confirmed account of its initial trigger.

## Immediate recovery

1. Inspect failed `/_next/static/` requests in the browser network panel. Confirm
   the status, content type, `CF-Cache-Status`, `Age`, and `Cache-Control`.
2. If the origin now serves the affected assets, use Cloudflare's custom purge
   to purge the **exact failing URLs**, including the relevant hostname. Do not
   purge the whole site unless necessary. Check both affected and newly opened
   sessions. A browser may retain an error independently of the edge cache; ask
   affected users to clear cached files or hard reload.
3. Run the opt-in browser smoke check below. An HTTP 200 for HTML or a healthy
   Kubernetes readiness probe alone does not prove hydration or menus work.

## Prevent recurrence

* In Cloudflare Cache Rules, scope the policy to `www.1694.io` and paths
  starting with `/_next/static/`. Preserve origin TTLs for successful hashed
  assets, and set an Edge TTL override of **No store** for `400–599`. Avoid
  overriding Browser TTL: use **Respect Existing Headers**, and verify that
  the origin or an edge response policy sends `Cache-Control: no-store` for
  asset errors. Edge TTL alone does not control browser caching. Check for
  later rules that override either setting. The Cloudflare configuration is
  external to this repository; merging code does not apply it. Request the
  same missing asset twice to check that no edge `HIT` is returned and that
  both responses say `no-store`. Then check that a real hashed JavaScript
  asset returns 200 and remains cacheable. See [Cloudflare’s status-code TTL
  documentation](https://developers.cloudflare.com/cache/how-to/configure-cache-status-code/).
* Publish all build assets to shared versioned storage before routing traffic to
  a new build, and retain prior builds for a defined client/session lifetime.
  Ensure every replica can serve assets from both builds throughout rollouts and
  after old pods terminate. Agree on storage, retention and rollback before
  implementing; no shared asset store is provisioned by this repository today.
* Run the browser smoke check after Preview and production deploys and alert on
  failures. A single post-deploy check is not a substitute for testing traffic
  during a rollout or monitoring multiple edge locations.

## Read-only smoke check

From `frontend/`, with dependencies and Chrome installed:

```sh
SMOKE_BASE_URL=https://www.1694.io pnpm test:production-smoke
```

The explicit origin is required. The check opens the English home page and a
known governance action, rejects failed Next.js JavaScript responses, and opens
the wallet dropdown. It uses no credentials and makes no changes to the site.
For local debugging, a disposable `http://localhost` or `http://127.0.0.1`
origin is allowed. The known action may need updating if it is removed. This
check is manual and is not wired into the production deployment pipeline.
