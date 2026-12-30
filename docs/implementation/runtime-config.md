# Runtime settings (#727)

Operators change approved app settings in the private Payload CMS. The backend, queue pods and frontend pick up a published revision within about a minute, without a build or rollout, and keep working when Payload is down. Payload is the editing surface, never a dependency of a request.

## Model

- **Allowlist.** [`runtime-settings.contract.ts`](../../packages/runtime-config/src/runtime-settings.contract.ts) registers exactly the `live` candidates of the [inventory](app-settings-inventory.json): id, kind, fail-safe, networks, owner, whether it is public, and a `baseline` that reads the deployment env exactly as the current consumer does. `cms/src/runtime-settings.contract.ts` is a checked byte-for-byte copy, and the frontend image copies the file. Deploy-managed and retired controls, secrets and URLs are never editable.
- **Revision.** A whole override map with `revision`, `basedOn`, `reason` and `publishedAt`. A missing id inherits the deployment baseline. An explicit `false` is an override. Revisions are append-only in the CMS and the app database. Rollback means publishing a new revision with an earlier revision's values.
- **Kinds.** `switch` replaces the baseline. `pause` can only turn a workflow off (`baseline && value`), so a revision can never enable mail, intake or notifications that the deployment has not provisioned. Server-side authorization, consent and approval checks stay where they are.
- **Paired settings.** One id drives both apps, for example `treasury-drep-turnout` covers both the analytics page and the backend history.

## Flow

1. An operator proposes and publishes in **App settings**. High-risk changes need a second operator; direct collection writes are denied. The CMS assigns `basedOn + 1` under a unique index. A stale or concurrent publish fails with 409 or a unique error and is never merged. Values are validated against the allowlist and the CMS's `RUNTIME_CONFIG_NETWORK`.
2. Each backend and queue replica polls `GET <cms>/runtime-config/current` every 15 s using the shared bearer token. It validates the revision and appends it to `runtime_config_revision`. A different body for an existing number (`conflict`) or an older revision (`regressed`) is not accepted. The replica then records the confirmation time in `runtime_config_source`, so all replicas report the same freshness.
3. Requests read an in-memory snapshot. Boot never waits: a fresh replica loads the newest stored revision before it asks the CMS. If the database is also unavailable, it keeps its last snapshot.
4. The backend serves `GET /runtime-config`, which returns public overrides and the effective treasury turnout decision only. The frontend server reads it through `getRuntimeConfig()` with a 15 s per-process cache. On failure it keeps the last good projection marked `stale`, or falls back to the env baseline marked `degraded`. Pass the snapshot to client components with `RuntimeConfigProvider`/`useRuntimeSetting`, so the server render and hydration agree. Gate backend routes with `@RequireRuntimeSetting(id)` (404 when off); a client holding an older page cannot reach a route that is now off. The gate accepts only settings whose baseline is in the backend env.

The expected time from publish to user-visible change is at most 15 s poll + 15 s frontend cache + request time, within the 60 s target.

## Status and fail-safes

`GET /healthz/runtime-config` reports `status`, `revision`, `ageSeconds`, `lastError` (`unreachable`, `rejected`, `invalid`, `conflict`, `regressed`) and `divergentFromBaseline`. It is not part of readiness.

| Status | Meaning |
| --- | --- |
| `env` | No source is configured. Deployment values are authoritative (today's behaviour). |
| `fresh` | A replica confirmed the current revision within `RUNTIME_CONFIG_STALE_SECONDS` (120). |
| `stale` | Last confirmation is older, or this revision has never been confirmed. Read-side settings keep it. |
| `degraded` | No revision could be read at all. Read-side settings use the env baseline. |

`pause` settings have fail-safe `off`. After `RUNTIME_CONFIG_FAIL_SAFE_SECONDS` (600) without confirmation, or with no known state, they stop instead of silently resuming. A CMS outage longer than ten minutes therefore pauses runtime-controlled outbound workflows until the CMS is back. The operational readers below use this rule at their server-side boundaries.

## Enabling an environment (Ops)

Enable the source with a parity revision before changing any live value. #729 wires the read-side consumers; #730 covers pause settings.

1. Create one random token (at least 32 characters) as `RUNTIME_CONFIG_READ_TOKEN` in a Secret in the app namespace, which the CMS release shares; both read the same Secret. Use the platform secret manager.
2. CMS values: `runtimeConfig.network` (`preview` or `mainnet`), `runtimeConfig.readTokenSecret`, and `runtimeConfig.allowFrom` set to the app namespace with backend pod labels `{app: nestjs, service: backend}` in `podLabels` and queue pod labels `{app: nestjs, service: queue}` in `queuePodLabels` (both are in the repo's Preview and production values). Upgrade the CMS release before the app: its NetworkPolicy then admits only those pods, and a queue pod it does not admit records `unreachable`.
3. Print the baseline in a backend pod with `node dist/src/runtime-config/print-baseline.js` (ids and booleans only). The setting owners review it. In App settings, create and review a proposal for revision 1 with a reason that names the reviewed image tag. Use Inherit deployment for settings that should continue to follow env. A different operator approves a proposal that includes a high-risk override. It leaves out `agent-tools`, `entity-claim-entry` and `sitemap`: their baselines exist only in the frontend env (`baselineApp: 'frontend'`), so revision 1 must not set them and they keep inheriting the frontend's deployment values.
4. App values: `backend.runtimeConfig.sourceUrl` (`http://<release>-payload.<cms-namespace>.svc.cluster.local:3000/runtime-config/current`) and `backend.runtimeConfig.readTokenSecret`. The chart gives both to the backend and the queue pods. Deploy.
5. Check `/healthz/runtime-config` until it shows `status: fresh`, `revision: 1`, `divergentFromBaseline: []`. That is the parity proof required before any reader switches. It compares backend-env settings only; before #729 switches a frontend-only setting, confirm its id is still absent from the published revision. Stop the CMS (Preview only, with approval) and confirm the public site and backend health are unaffected and the status turns `stale`.

To turn runtime settings off, clear the two backend values in a reviewed rollout. The app returns to `env` status and deployment values; stored revisions stay as history. **Source-disabled is not the outage fail-safe.** Before disabling the source, make sure an affected workflow cannot resume from its deployment baseline while its Payload pause is bypassed. See the [Payload rollout and recovery runbook](payload-rollout-recovery.html) for the approval and reversal steps.


## Jobs in the queue pods (#806)

The queue backend runs the same `RuntimeConfigService` from `packages/runtime-config`, so a job injects it and checks `isEnabled(id)` as the backend does, including the outage rules above. The chart gives the queue pods the same source and token as the backend.

A setting also needs its deployment baseline in the queue pods; without it the setting reads as off there and the job does nothing. `ADDER_NOTIFICATIONS_ENABLED` and the `backend_env` switches (such as `ENTITY_MAIL_ENABLED`) already reach them. The analytics, sentiment, turnout and budget archive switches gate API reads and stay on the backend. `COMMUNITY_FEEDBACK_ENABLED` comes from the community feedback Secret; the chart gives the queue pods that switch and the project name, not the bot token (#812). When a job moves, check that its baseline is there.

`/healthz/runtime-config` reports the backend replica that answers. A queue pod logs a change of source state (`Runtime config source unreachable`, then `recovered`).

## Read-side rollout (#729)

- Claim entry (direct route and ownership links) is independent of confirmation and server authorization. `ENTITY_CLAIMS_ENABLED` is the server baseline. The frontend image entrypoint inherits the legacy deployment key if the server key is unset; neither the flag nor its published value requires patching browser assets. For local `next dev`, set the server key directly.
- `agent-tools` (#847) covers the browser agent tools and Chrome's WebMCP trial token as one decision. While it is off, no page sends the token and a browser with WebMCP registers no tool. The token goes out from `frontend/src/proxy.js` and the browser asks `/api/agent-tools`, because static pages cannot carry a live value. A change applies from the next page load. The chart's baseline is off, and the Preview deploy job turns it on (`PREVIEW_AGENT_TOOLS_ENABLED`).
- `mcp-server` (#859) covers `/mcp` on the API, the same tools for agents outside a browser. It is separate from `agent-tools`. While it is off the route answers 404, and `/learn/ai-agents` says so (#860). For that the setting is public: the API reports its value to the frontend. A change applies to the next request once the pods have read it. The chart's baseline is off (`MCP_SERVER_ENABLED`), and the Preview deploy job turns it on (`PREVIEW_MCP_SERVER_ENABLED`). Deploy the CMS as well before changing it there: an older CMS does not know the setting.
- `public-api` (#902) covers `/v1` on the API, which answers 404 while it is off. The public pods cannot reach the CMS, so they read the stored setting from the database, at most every 15 seconds ([spec](../specs/902-public-api-limits.md#the-off-switch)). It does nothing where those pods do not run. `/learn/api` says so while it is off (#905). The chart's baseline is off (`PUBLIC_API_ENABLED`), on Preview too. Deploy the CMS as well before changing it there.
- `/robots.txt` keeps its existing app-origin policy and only advertises a sitemap when the same canonical HTTPS Mainnet gate permits `/sitemap.xml`. Both responses are `no-store`; verify the edge does not override them and purge an older cached XML response before measuring. Preview must never emit production inventory, even with a published override.
- The treasury turnout panel and API share the backend's effective decision, including for a revision with no explicit override. A frontend replica can lag for up to its 15-second snapshot TTL; the API always applies its current decision. Without a usable projection the frontend keeps its last known setting or uses the deployment baseline.
- Delegation count and CIP-179 feed readers use their runtime settings. The activity cache separates results by the feed setting so a flip cannot reuse a page from the other setting. The existing feed applicability, pagination and upstream empty/error handling remain in force.
- Action turnout and delegation stake accept effective overrides only on Preview. Mainnet retains its existing env baselines; older revisions that contain these keys are still valid. Keep the existing deployment baselines and Preview aliases until rollback and parity have been proven.
- Leave sentiment projection and the GovTool budget archive on their existing deployment controls until their dependencies and Preview restrictions are verified. No footer permission or UI flag changes.

### Preview acceptance before pilot activation

1. Record the deployed image and pod identities and confirm a fresh parity revision. Independently query the deployed **Preview Cardano gateway** using its authorized read credential: verify proposal turnout for a known Preview action and `delegation-stake` for a known closed Preview epoch; compare the response's network, freshness and values against a known-good fixture or upstream record. Check the `delegation-count` projection on a known closed epoch as well. A successful app page, empty envelope or fallback is not proof of gateway capability.
2. Publish one switch at a time, wait for the public and health revisions to converge, and observe both directions on the same deployment. Verify disabled readers do not use the relevant gateway, enabled results match the verified source, and missing/failed upstream reads are still shown as unavailable or partial, never fabricated values. Test the CIP-179 feed on applicable and filtered queries with existing rows intact; verify both activity and governance surfaces. Compare the treasury panel and backend route at the same revision.
3. Flip claim visibility, verify direct entry and ownership links, and follow a valid Preview confirmation link while entry is off. Verify Preview never emits or advertises the sitemap. Test actual sitemap on/off only on a canonical HTTPS Mainnet rollout with separate approval; check robots and edge cache behavior before and after.
4. Roll back by publishing the previously reviewed values as a new revision. Record convergence, image/pod identities and any outage behavior under #733. Do not remove baseline env values until parity and rollback are confirmed.

## Operational switches (#730)

These six switches narrow the existing deployment eligibility. Only a runtime-config operator can propose a change, and a different operator must publish any change to a pause setting, including clearing a pause or rolling one back. The workflow owner must approve a resume operationally; a revision can never enable a workflow whose deployment baseline is off. Existing consent, authentication, rate limits, approved templates, network restrictions and credential checks still apply. The private decisions are not projected to browsers. Do not remove the runtime-config source as an emergency rollback: `env` mode restores deployment baselines and could unpause a workflow.

| Switch and owner | Behavior while paused |
| --- | --- |
| `feedback-intake` — Community | Reject new submissions and stop feedback mail; existing receipts and metrics remain readable. A reservation that has not reached GitLab becomes retryable; reconcile a request already sent rather than writing it again. |
| `feedback-mail` — Community | Stop adding contacts, recording update hooks and claiming queued mail. An authenticated hook is acknowledged and dropped, so GitLab does not mark it as failing. Unclaimed work can resume if still eligible; confirmation, opt-out and expiry still work. Claims already consumed as the pause takes effect are not replayed; a user may request a new verification under the existing limits. |
| `translation-intake` — Localization | Reject registration without recording a signup; reviewer metrics stay available. Resume uses the existing username/locale deduplication. |
| `adder-notifications` — Notifications | Reject authenticated producer events while paused; no new chat sends from the queue. Keep pending jobs and release a lease that has not started an outbound call. Unsubscribe and unlink remain available. No pause-triggered retry or replay of completed jobs. |
| `entity-mail` — Entity registry | Authorized decisions still record their messages in the decision transaction. Stop draining the outbox; resume eligible rows under existing attempts, row locks and delivery policy. |
| `claim-mail` — Entity registry | Return temporarily unavailable rather than sending confirmation mail. Existing confirmation links work; no replay queue is added. |

A side effect already started is in flight: pause cannot recall it. Feedback mail deliberately does not replay a consumed claim; the existing Telegram and entity-mail retry policies still apply to genuinely failed or ambiguous deliveries, and do not provide exactly-once delivery across provider failures. Before resuming Adder, the Notifications owner must check pending jobs and the producer's retry and rollback position. Intake does not acknowledge events during the pause; do not resume with an unreconciled stream or uncertain pending deliveries.

Survey publishing and note-key publication stay deployment-managed (Voting Center owner). Their transaction, witness, wallet and public-key registry boundaries need separately approved pause semantics. Signer identity, signing parameters, credentials and internal URLs are not live inputs.

### Preview acceptance before activation

1. With the workflow owners, confirm the reviewed parity revision, protected deployment eligibility and sandbox destinations. Use only disposable test data. Record the image, pods and current revision.
2. Publish one pause with a separate operator. Check the revision on each replica before testing direct intake and existing queued work. Verify there are no new outbound effects for the paused workflow and that unauthorized calls still fail. Hold the pause through a simulated CMS outage on Preview, including a replica restart, and confirm it does not resume.
3. Have the owner review backlog eligibility before a separate operator clears the pause. Confirm only eligible pending work resumes, with no replay of completed work, and roll back using a new reviewed revision. Record evidence under #733. Do not run these checks against live mail, signing or production queues without a separate approved plan.
