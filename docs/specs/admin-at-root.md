# Staff admins at the origin root

The Payload CMS and the queue dashboard each have a dedicated, Authentik-gated origin (`cms[-preview].2lovelaces.io`, `queues[-preview].2lovelaces.io`). Each origin serves one admin, so the admin lives at `/` instead of under `/admin` or `/queues`.

## Requirements

- **CMS.** Payload's admin route is `/`. Its login is `/login`, the app-settings view `/app-settings` and the external-models view `/external-models`. Navigation links and the "back to dashboard" link point at those paths.
- **CMS server routes are unchanged.** `/api/*`, `/health/live`, `/health/ready`, `/published/*`, `/runtime-config/current`, `/site-display` and `/workstreams/*` keep answering as before; the admin catch-all must not shadow them.
- **Queue dashboard.** Bull Board is mounted at `/`. The queue worker serves no other HTTP route, so the placeholder `GET /` controller is removed. Probes stay TCP on port 9999.
- **Authentik.** The production CMS and queue applications launch at their origin root.

## Test cases

1. CMS: `GET /` without a session redirects to `/login`; `GET /login` answers 200; a signed-in `GET /` renders the dashboard at path `/`.
2. CMS: `GET /health/live` still answers 200 with the admin at `/`.
3. Queue worker: `GET /` answers 200 with the Bull Board HTML.
4. Infra: the `1694-cms` and `1694-queues` Authentik applications launch at `https://<host>`.
