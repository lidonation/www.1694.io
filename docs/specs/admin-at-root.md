# Staff admins at the origin root

The Payload CMS and the queue dashboard each have a dedicated, Authentik-gated origin: `cms.1694.io` and `queues.1694.io`, with `preview-cms.1694.io` and `preview-queues.1694.io` on Preview. Each origin serves one admin, so the admin lives at `/` instead of under `/admin` or `/queues`.

## Requirements

- **CMS.** Payload's admin route is `/`. Its login is `/login`, the app-settings view `/app-settings` and the external-models view `/external-models`. Navigation links and the "back to dashboard" link point at those paths.
- **CMS server routes are unchanged.** `/api/*`, `/health/live`, `/health/ready`, `/published/*`, `/runtime-config/current`, `/site-display` and `/workstreams/*` keep answering as before; the admin catch-all must not shadow them.
- **Queue dashboard.** Bull Board is mounted at `/`. The queue worker serves no other HTTP route, so the placeholder `GET /` controller is removed. Probes stay TCP on port 9999.
- **Routing.** This chart owns the four HTTPRoutes in its own namespace, on the existing `*.1694.io` ListenerSet; no new certificate. Each route sends `/outpost.goauthentik.io/` to `authentik-server` ungated, browser navigation through the host pin and the redirecting gate, and everything else through the host pin and the plain-401 pair. The authentik release supplies those Middlewares (`gatewayNamespace`) and the callback ReferenceGrant (`callbackGrant`); the app's GitLab agent cannot write to the `authentik` namespace.
- **CMS ingress.** A NetworkPolicy admits Traefik to the Payload port, alongside the CMS chart's reader allowances.
- **Authentik.** The production CMS and queue applications launch at their origin root; Preview tiles stay hidden.

## Test cases

1. CMS: `GET /` without a session redirects to `/login`; `GET /login` answers 200; a signed-in `GET /` renders the dashboard at path `/`.
2. CMS: `GET /health/live` still answers 200 with the admin at `/`.
3. Queue worker: `GET /` answers 200 with the Bull Board HTML.
4. Chart: each admin route has the three rules above with the right slug, host and backend, and its host joins the ListenerSet and probe guard; an empty host drops the route.
5. Infra: the `1694-cms` and `1694-queues` Authentik applications launch at `https://<host>`.
