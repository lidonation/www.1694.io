# Runtime settings (#727)

Operators change approved app settings in the private Payload CMS. The backend and frontend pick up a published revision within about a minute, without a build or rollout, and keep working when Payload is down. Payload is the editing surface, never a dependency of a request.

## Model

- **Allowlist.** [`runtime-settings.contract.ts`](../../backend/src/runtime-config/runtime-settings.contract.ts) registers exactly the `live` candidates of the [inventory](app-settings-inventory.json): id, kind, fail-safe, networks, owner, whether it is public, and a `baseline` that reads the deployment env exactly as the current consumer does. `cms/src/runtime-settings.contract.ts` is a checked byte-for-byte copy, and the frontend image copies the file. Deploy-managed and retired controls, secrets and URLs are never editable.
- **Revision.** A whole override map with `revision`, `basedOn`, `reason` and `publishedAt`. A missing id inherits the deployment baseline. An explicit `false` is an override. Revisions are append-only in the CMS and the app database. Rollback means publishing a new revision with an earlier revision's values.
- **Kinds.** `switch` replaces the baseline. `pause` can only turn a workflow off (`baseline && value`), so a revision can never enable mail, intake or notifications that the deployment has not provisioned. Server-side authorization, consent and approval checks stay where they are.
- **Paired settings.** One id drives both apps, for example `treasury-drep-turnout` covers both the analytics page and the backend history.

## Flow

1. An operator proposes and publishes in **App settings**. High-risk changes need a second operator; direct collection writes are denied. The CMS assigns `basedOn + 1` under a unique index. A stale or concurrent publish fails with 409 or a unique error and is never merged. Values are validated against the allowlist and the CMS's `RUNTIME_CONFIG_NETWORK`.
2. Each backend replica polls `GET <cms>/runtime-config/current` every 15 s using the shared bearer token. It validates the revision and appends it to `runtime_config_revision`. A different body for an existing number (`conflict`) or an older revision (`regressed`) is not accepted. The replica then records the confirmation time in `runtime_config_source`, so all replicas report the same freshness.
3. Requests read an in-memory snapshot. Boot never waits: a fresh replica loads the newest stored revision before it asks the CMS. If the database is also unavailable, it keeps its last snapshot.
4. The backend serves `GET /runtime-config`, which returns public settings and effective booleans only. The frontend server reads it through `getRuntimeConfig()` with a 15 s per-process cache. On failure it keeps the last good projection marked `stale`, or falls back to the env baseline marked `degraded`. Pass the snapshot to client components with `RuntimeConfigProvider`/`useRuntimeSetting`, so the server render and hydration agree. Gate backend routes with `@RequireRuntimeSetting(id)` (404 when off); a client holding an older page cannot reach a route that is now off. The gate accepts only settings whose baseline is in the backend env.

The expected time from publish to user-visible change is at most 15 s poll + 15 s frontend cache + request time, within the 60 s target.

## Status and fail-safes

`GET /healthz/runtime-config` reports `status`, `revision`, `ageSeconds`, `lastError` (`unreachable`, `rejected`, `invalid`, `conflict`, `regressed`) and `divergentFromBaseline`. It is not part of readiness.

| Status | Meaning |
| --- | --- |
| `env` | No source is configured. Deployment values are authoritative (today's behaviour). |
| `fresh` | A replica confirmed the current revision within `RUNTIME_CONFIG_STALE_SECONDS` (120). |
| `stale` | Last confirmation is older, or this revision has never been confirmed. Read-side settings keep it. |
| `degraded` | No revision could be read at all. Read-side settings use the env baseline. |

`pause` settings have fail-safe `off`. After `RUNTIME_CONFIG_FAIL_SAFE_SECONDS` (600) without confirmation, or with no known state, they stop instead of silently resuming. A CMS outage longer than ten minutes therefore pauses runtime-controlled outbound workflows until the CMS is back. Readers switch to this rule in #730; until then nothing reads it.

## Enabling an environment (Ops)

Readers are not switched in #727; #729 and #730 move each consumer. Turning the source on beforehand is safe and proves parity.

1. Create one random token (at least 32 characters) as `RUNTIME_CONFIG_READ_TOKEN` in a Secret in **both** the CMS namespace and the app namespace. Use the platform secret manager.
2. CMS values: `runtimeConfig.network` (`preview` or `mainnet`), `runtimeConfig.readTokenSecret`, and `runtimeConfig.allowFrom` set to the app namespace with backend pod labels `{app: nestjs, service: backend}`. Upgrade the CMS release. Its NetworkPolicy then admits only those pods.
3. Print the baseline in a backend pod with `node dist/src/runtime-config/print-baseline.js` (ids and booleans only). The setting owners review it. In App settings, create and review a proposal for revision 1 with a reason that names the reviewed image tag. Use Inherit deployment for settings that should continue to follow env. A different operator approves a proposal that includes a high-risk override. It leaves out `entity-claim-entry` and `sitemap`: their baselines exist only in the frontend env (`baselineApp: 'frontend'`), so revision 1 must not set them and they keep inheriting the frontend's deployment values.
4. App values: `backend.runtimeConfig.sourceUrl` (`http://<release>-payload.<cms-namespace>.svc.cluster.local:3000/runtime-config/current`) and `backend.runtimeConfig.readTokenSecret`. Deploy.
5. Check `/healthz/runtime-config` until it shows `status: fresh`, `revision: 1`, `divergentFromBaseline: []`. That is the parity proof required before any reader switches. It compares backend-env settings only; before #729 switches a frontend-only setting, confirm its id is still absent from the published revision. Stop the CMS (Preview only, with approval) and confirm the public site and backend health are unaffected and the status turns `stale`.

To turn runtime settings off, clear the two backend values. The app returns to `env` status and deployment values; stored revisions stay as history.
