# Frontend overload protection

## Problem

On 2026-12-28, from about 20:00 to 20:02 UTC, `www.1694.io` answered about 2,500 requests with `502` or `503`. A crawler with the user agent `Lightpanda/1.0` sent about 98% of the site's logged requests, from more than 1,000 addresses, and also called the API directly. Both frontend pods reached their `600m` CPU limit, answered `/api/healthz` too slowly and left rotation together. One was also restarted.

## Behaviour

- **Crawler guard.** Traefik answers `403` to any user agent that contains `lightpanda`, in any case, on the site and API hosts. The pattern is `crawlerGuard.userAgentRegex` in `chart/values.yaml`. Per-address rate limits would not help: the busiest address sent 86 requests in ten minutes.
  - `/og/<type>/<id>/` share images keep their own, more specific route and are not covered.
  - A crawler that changes its user agent is not blocked. The CPU and autoscaling changes are the protection for that case.
- **CPU.** Each frontend pod may use up to 2 CPUs and requests `250m`.
- **Autoscaling.** In production the frontend runs 2 to 5 pods and adds pods when average CPU use passes `500m` per pod. Next.js renders on one thread, so a pod slows down near one core, well before the CPU limit. Preview keeps one pod.
  - A deploy keeps the current number of pods, within those bounds.
- **Health checks.** A pod leaves rotation after about 50 seconds of failed checks (was 20) and restarts after about two minutes (was one). A pod that really hangs therefore receives traffic for up to 30 seconds longer than before.

## Test cases

- The guard covers exactly the site and API hosts in both environments, matches Lightpanda, and spares browsers, search engines, link previews, health checks and an empty user agent.
- Disabling the guard removes its route and Middleware.
- Production has an autoscaler from 2 to 5 pods at `500m`. Preview, and a frontend scaled to zero, have none.
- A deploy keeps the live pod count when it is between 2 and 5, and otherwise uses the nearer bound.
- A maximum below the minimum, a missing maximum or a zero CPU target stops the deploy before anything changes.
- The CPU limit is 2. The restart window is at least twice the readiness window.
