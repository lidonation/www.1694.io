# Roll out, or roll back, ADA Handles

ADA Handles ([spec 16](../specs/ui-ux/16-ada-handles.md), placement as amended on
18 December 2026 in [#753](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/753))
are off unless both switches below are on for a network. The release owner records
each rollout and rollback in #753 using the [evidence template](#evidence-template),
with no wallet, stake address, IP address or other user identifier.

## Switches

Both live in the network's CI/CD file variables and reach the pods on the next
deploy of that environment, even when no image changed: the chart rolls the
API pods when any `ADA_HANDLE_*` value changes and the website pods when any
`NEXT_PUBLIC_*` value changes. Neither is a CMS or runtime setting.

| Variable | File variable | Off | On |
| --- | --- | --- | --- |
| `ADA_HANDLE_ENABLED` | `ENV_FILE_BACKEND` | Unset or `false`: `POST /handles/lookup` and `GET /handles/resolve/:name` answer `503`; no request reaches the Handle API and nothing is cached | `true` |
| `NEXT_PUBLIC_ADA_HANDLE_ENABLED` | `ENV_FILE_FRONTEND` | Unset or anything but `true`: no chip, no lookup request from browsers, `$handle` is ordinary search text with the earlier search label, `/voters/$name` is an ordinary voter route, no ADA Handles row in Preferences | `true` |

Turn the website switch on only where the API switch is on, and turn both off
together. The website reads its switch from the document on every request, so a
deploy changes it for visitors at once; static assets never carry it.

Supporting backend settings, set once per network:

| Variable | Value |
| --- | --- |
| `ADA_HANDLE_TRUSTED_PROXIES` | The hops between Cloudflare and the API: the cluster pod networks `10.42.0.0/16,fd42:42::/56` followed by the [Cloudflare ranges](https://www.cloudflare.com/ips/) Traefik already trusts (`forwardedHeaders.trustedIPs` on the `traefik` DaemonSet). Without it every visitor shares one 60 lookups per minute quota per API pod. At most 32 entries. |
| `ADA_HANDLE_REQUESTS_PER_SECOND` | Leave unset. Against the public API: 4 per second per network, under the published 5 ([#736](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/736) confirmed usage and needs no key); 1 to 4 allowed. Against the self-hosted API: 50 per second; 1 to 100 allowed. |
| `ADA_HANDLE_API_URL` | Unset uses the public `api.handle.me` (or `preview.api.handle.me`). Set it to the self-hosted Handle API to lift the public limit; see [Self-hosted Handle API](#self-hosted-handle-api). An origin only: `https://…`, or `http://<service>.<namespace>.svc.cluster.local:<port>`. Anything else stops the API from starting. |

## Self-hosted Handle API

Infrastructure runs the Kora Labs Handle API beside the Koios gateway, reading the Mainnet Ogmios in `lidolovelace`, with its own Valkey as the Handle index ([infrastructure#132](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/issues/132), its runbook `wiki/runbooks/handles-api.md`). Mainnet only for now; Preview keeps the public API until a Preview Ogmios exists.

Switch a network over:

1. Confirm the self-hosted API is current: its `/health` reports caught up, and `GET /handles/goose@drep` and `GET /holders/<a stake address with a handle>` return the same as `api.handle.me`. While it returns `202` the backend backs off and caches nothing, so switching early only delays handles.
2. Check the API pods can reach it, and the queue pods, which refresh the DRep handle list (`deploy/www-1694-queue-backend`): `kubectl -n voltaire exec deploy/www-1694-backend -c app -- node -e 'fetch("http://koios-gateway-mainnet-handles-api.koios-gateway.svc.cluster.local:3141/health").then(r=>console.log(r.status))'` prints `200`.
3. Add `ADA_HANDLE_API_URL=http://koios-gateway-mainnet-handles-api.koios-gateway.svc.cluster.local:3141` to `ENV_FILE_BACKEND` and leave `ADA_HANDLE_REQUESTS_PER_SECOND` unset (50 per second). Redeploy the environment; the chart rolls the API and queue pods.
4. Over the next hour the summed `ada_handle_client` `busy` count should fall to about 0, and `found`/`not_found` should look like before. Opening Pulse now warms every address on the page in the background, so a second load shows its handles.

Switch back: remove `ADA_HANDLE_API_URL` (and any `ADA_HANDLE_REQUESTS_PER_SECOND` above 4, which the public origin refuses) and redeploy. Do not flush the `ada-handle:{network}:*` keys in either direction: both sources serve the same chain data, and cached answers expire on their own.

## Quota

- The public Handle API allows 5 requests per second per caller. All API replicas of a
  network share one Redis-coordinated budget (4 per second against the public API,
  50 against the self-hosted one), so scaling the API does not raise outbound traffic.
- Answers are cached in Redis: found 12 hours, none 24 hours. A Handle API failure is retried after 10 minutes; `busy` (our own queue was full, no provider call made) is handed to a background fill on that API pod, which works through those addresses at the shared rate so a cold page is answered within seconds; the reader's 5-second retry picks the answers up.
  A cold cache after a Redis change refills over the first busy hours.
- Each browser may make 60 lookups per minute; checked answers are remembered for
  10 minutes, so scrolling and remounts do not ask again.
- Sum the `ada_handle_client` events per network across API pods (one per pod per
  minute) for outcome counts: `ok`, `not_found`, `rate_limited`, `catching_up`,
  `timeout`, `upstream`, `malformed`, `busy`. Persistent `rate_limited` or
  `busy` means the budget is saturated. Against the public API, lower traffic,
  roll back or switch to the self-hosted API; never raise the rate above 4 (the
  backend refuses it). Against the self-hosted API, raise
  `ADA_HANDLE_REQUESTS_PER_SECOND` (at most 100) after checking the handles
  Valkey's latency with infrastructure.

## Roll out

1. **Preview, API.** In `ENV_FILE_BACKEND` (scope `preview`) set
   `ADA_HANDLE_ENABLED=true` and `ADA_HANDLE_TRUSTED_PROXIES` as above.
2. **Preview, website.** In `ENV_FILE_FRONTEND` (scope `preview`) set
   `NEXT_PUBLIC_ADA_HANDLE_ENABLED=true`.
3. **Deploy Preview.** Retry the latest successful `app-preview` job on `dev`
   (a retried job reads the current variables), or merge to `dev`.
4. **Smoke Preview** (section [Smoke check](#smoke-check)) with handles on.
5. **Rehearse the rollback on Preview:** set both switches to `false`, redeploy,
   run the smoke check with handles off, then set both back to `true`, redeploy
   and smoke again. Record times for each step.
6. **Approve.** The release owner records approval in #753 with the Preview
   evidence. Mainnet waits for it.
7. **Release.** Merge `dev` into `main` so `main` carries the website switch code.
8. **Mainnet, switches.** Repeat steps 1 and 2 on the `production` scope.
9. **Deploy Mainnet.** On the `main` pipeline run the manual `production` job
   (after `app-preview`). With no code change, start a `main` pipeline from
   **Build > Pipelines > Run pipeline** with `FORCE_DEPLOY_WEBSITE=true`.
10. **Smoke Mainnet**, then watch the `ada_handle_client` outcomes for an hour.

## Roll back

Any sign of harm (a page that fails to render, wrong holder, saturated quota,
provider request, or a terms change) is enough; no approval is needed.

1. Set `NEXT_PUBLIC_ADA_HANDLE_ENABLED=false` and `ADA_HANDLE_ENABLED=false` in
   that network's file variables.
2. Redeploy that environment: Preview as in step 3; Mainnet with the manual
   `production` job, or a `FORCE_DEPLOY_WEBSITE=true` pipeline on `main`.
3. Run the smoke check with handles off and record it in #753.

Do not flush Redis or the `ada-handle:{network}:*` keys to roll back; with the
API switch off they are never read and expire on their own.

## Smoke check

| Surface | Handles on | Handles off |
| --- | --- | --- |
| DRep directory | A DRep with an `@drep` SubHandle shows the chip beside its name, or in place of "No name provided"; rows do not move when chips arrive | No chip; the search field reads "Search DReps" |
| DRep delegators | Chips sit before stake addresses; each address is still visible and copies in full | Addresses only |
| Directory search | `$name@drep` finds the DRep; `$name` shows the voter card | `$name` is ordinary text search; no `/handles/resolve` request |
| `/voters/$name` | 302 to `/voters/<stake address>` with the "You opened" notice | Ordinary voter route for the literal text; no redirect |
| Network panel | `POST /handles/lookup` answers 200 in batches | No `/handles/` request at all |
| API | `GET /handles/resolve/<known handle>` answers 200 | 503 |
| Governance | Votes, delegation and signing are unchanged; no chip in signing steps | Same |

## Evidence template

Copy into a comment on #753 for each environment and step.

```text
Environment: Preview | Mainnet
Step: enable | rollback rehearsal | re-enable | rollback
Release version and commit:
Release owner:
Approval (Mainnet only): link to the approval comment
Switches set (UTC):            Deploy job and finish (UTC):
Smoke check (UTC): pass | fail, surfaces checked:
Handle API outcomes, first hour, summed across API pods:
  ok / not_found / rate_limited / catching_up / timeout / upstream / malformed / busy
Cache hits (lookups answered without an outbound call), if measured:
Lookup route errors (4xx, 5xx counts):
Rollback evidence: no /handles/ requests from the browser; API answers 503
Notes:
```
