# Private Payload CMS

This Helm release runs alongside the 1694.io app, not inside the public frontend release. The app does not import it, use its database, route to it, or wait for it. The one exception is opt-in: when runtime settings are enabled, backend pods poll a token-protected endpoint and keep the last validated revision, so the CMS is still not a request dependency (see [runtime settings](../docs/implementation/runtime-config.md)). The CMS reads the app database only through a read-only login (see [App models](#app-models)). No CMS collection can change votes, tallies, wallets, signing or certified results. The operator-only handoff note is a versioned private record, not a feature flag; runtime settings live only in the append-only `runtime-config-revisions` collection.

## Access boundaries

| Role | Editorial drafts | Publications | Operations settings | Accounts |
| --- | --- | --- | --- | --- |
| Editor | Read, write, restore | Read current | None | Own profile read only |
| Publisher | Read and review | Read, write, restore | None | Own profile read only |
| Operator | None | None | Read, write, restore; publish runtime settings revisions (append-only) | Own profile read only |
| Anonymous | None | Projected `slug`, `title`, `body` via `/published/<slug>` only | None | None |

A publisher reviews the draft and saves the published copy under the same slug in Publications. Distinct storage prevents editorial writes from changing the published copy. This is the foundation, not the workstream or site-notice workflow. All three are private collections. The projected read has no draft/history mode and does **not** make the Service internet-facing.

## Preview installation and promotion

1. Ops confirms Cilium NetworkPolicy enforcement, DNS labels, CNPG and Barman Cloud plugin CRDs and the image registry pull configuration. The CMS installs as its own Helm release (`cms`) in the app's namespace: `voltaire-preview` for Preview and `voltaire` for production. The chart refuses any other namespace for an environment. Its objects are all named `cms-payload*`, its database is a separate CNPG cluster (`cms-payload-db`) with its own credentials, and its NetworkPolicy selects only the CMS pods, so it does not change the app's pods or policies. Confirm CNPG image, storage class, backup endpoint and bucket policy with Ops. Give each environment a dedicated bucket or scoped prefix, credentials restricted to its own prefix, off-cluster retention and alerts on stale/missing base backups or WAL. The chart appends the namespace to the configured destination.
2. Provision a namespaced session Secret with key `PAYLOAD_SECRET` (unique random value, at least 32 characters) and a backup Secret with `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `REGION`. Use the platform secret manager; never put secret values in Helm values, app env files or CI logs. CNPG creates a separate app-owner credential (`<release>-payload-db-app`) for the database `payload`; it does not use or inherit governance access.
3. Run the independent `build_payload` manual job from an approved `dev` or `main` commit (or let the pipeline ship it, see [Pipeline deployment](#pipeline-deployment)). Retain the immutable `:<commit>@sha256:<digest>` image reference along with the approved chart commit. Render and review the Preview profile using the commands below, then have Ops apply it. The app uses one replica and a Recreate strategy because its init container runs committed migrations before accepting traffic. A migration failure leaves only the CMS unavailable. Check init container logs, readiness and Barman backup success; do not override the migration gate.
4. Allow authorized staff only through a Kubernetes RBAC-scoped, loopback-only `kubectl -n voltaire-preview port-forward svc/cms-payload 3000:3000`; use `http://localhost:3000/`. Port-forward permission in the app namespace also reaches the app's own pods, so grant it only to staff already trusted with that namespace, never Secret reads or exec. The default chart has no ingress and denies all ordinary pod ingress to CMS except the configured app readers. Verify it from an unauthorized pod. For an approved private proxy later, require TLS, MFA and allowlisted ingress, and test that there is no direct network bypass. Do not bind a port-forward to a public interface.
5. Ops must confirm the hosting and organizational identity integration before any production install. The current fallback is individually provisioned local Payload accounts over private access, not organizational SSO. Approve an identity integration or explicitly approve a temporary local-account exception with an offboarding owner before enabling production. Never use public signup. Repeat Preview isolation and recovery checks before promoting the exact image digest.

### Reviewed Helm deployment

Prepare a separate, complete Ops values file for each environment. Use the existing chart keys `sessionSecret`, `runtimeConfig.readTokenSecret`, `database.backup.destination`, `database.backup.endpoint` and `database.backup.credentialsSecret`. These are names or non-secret locations only, not credentials. The read-token Secret must contain `RUNTIME_CONFIG_READ_TOKEN`; use different token values in Preview and production. Keep backup and storage choices in the change record and provision the Secrets in the app namespace independently. If enabling promotion signatures, use the appropriate environment-local `runtimeConfig.promotionKeySecret` described below.

From the reviewed checkout, with `CMS_IMAGE`, `PREVIEW_VALUES` and `PRODUCTION_VALUES` set to the reviewed inputs:

```sh
sh cms/deploy.sh render preview "$PREVIEW_VALUES" "$CMS_IMAGE"
sh cms/deploy.sh apply preview "$PREVIEW_VALUES" "$CMS_IMAGE"
# After successful Preview rehearsal and separate approval:
sh cms/deploy.sh render production "$PRODUCTION_VALUES" "$CMS_IMAGE"
sh cms/deploy.sh apply production "$PRODUCTION_VALUES" "$CMS_IMAGE"
```

Run `apply` from the approved Ops context only, with `KUBE_CONTEXT` and `PAYLOAD_CHANGE_REF` set. For production also set `PAYLOAD_PREVIEW_IMAGE` to the exact image reference from the Preview record and `PAYLOAD_PREVIEW_EVIDENCE` to that record's reference. The script accepts only the project registry's `1694-payload` image, compares the supplied image references and records the change and evidence references as the Helm release description (`helm history`); it does not verify approver identity or inspect the evidence. Ops must record and verify the image, values and chart commit before applying. Do not run two applies to the same namespace concurrently. The script does not create namespaces and does not roll back database migrations.

The profiles restrict ingress to the matching app's reader pods and keep Payload private. They do **not** change the public app deployment. After CMS readiness, follow [runtime configuration parity](../docs/implementation/runtime-config.md#enabling-an-environment-ops) to create the initial revision, and use the separately reviewed app deployment inputs to enable the matching backend source and editorial origins as described below. Keep the paired backend chart values in the managed app release inputs so future app deploys do not drop the wiring. Do this setup outside the no-redeploy measurement window. Complete the [#733 Preview rehearsal](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/733) before applying production; after production readiness and parity, run only the separately approved smoke.

### Pipeline deployment

Automatic CMS deployment is opt-in and independent of web deployments. It uses the `cms/deploy.sh` guards and runs on `dev` or `main` pushes that change CMS code or a shared CMS input:

1. Create the CMS Secrets (`PAYLOAD_SECRET`, backup credentials and, if used, the runtime-config read token) in `voltaire-preview` and `voltaire`. The pipeline's cluster agent can already deploy there; no infrastructure change is needed.
2. Create a **file** CI variable `PAYLOAD_OPS_VALUES` for each environment, scoped to `payload-preview` and `payload-production`, holding that environment's reviewed Ops values file (Secret names and backup locations only). Protect the production one.
3. Set the project variable `DEPLOY_PAYLOAD` to `true`.

| Pipeline | `build_payload` | `payload-preview` | `payload-production` |
| --- | --- | --- | --- |
| `dev` push with CMS changes | automatic | automatic | not offered |
| `main` push with CMS changes | automatic | automatic | manual |
| Either push with CMS changes and `DEPLOY_PAYLOAD` off | manual (build only) | not offered | not offered |
| Push without CMS changes | not offered | not offered | not offered |
| Manually started `main` pipeline with `FORCE_DEPLOY_PAYLOAD=true` | automatic | automatic | manual |

For a one-off shipment with no code changes, choose `main` in GitLab’s **New pipeline** screen and set `FORCE_DEPLOY_PAYLOAD=true` for that run. It does not require `DEPLOY_WEBSITE` or `DEPLOY_PAYLOAD`, but the provisioning above is still required. `build_payload` passes its digest-pinned image to `payload-preview`. That job saves the rendered manifest as an artifact, applies it with the pipeline URL as `PAYLOAD_CHANGE_REF`, then hands the same image and its own job URL (the Preview evidence) to `payload-production`, which can apply nothing else. Each namespace has its own resource group, so two pipelines never apply to it at once, and neither deploy can be cancelled once started. The CMS and the public app do not wait for each other, except that the [grants Job](#app-models) retries for about 10 minutes when the app database is missing a table or column.

Pressing **payload-production** is the production approval: check the Preview job, the CMS readiness and backups, and the #733 rehearsal steps first. This instance has no protected-environment approvers, so limit who can run it through branch protection on `main`.

#### Current provisioning (December 2026)

Both `voltaire-preview` and `voltaire` hold the same Secret names, with different values per environment:

| Secret | Keys | Use |
| --- | --- | --- |
| `cms-payload-session` | `PAYLOAD_SECRET` | `sessionSecret` |
| `cms-payload-runtime-config-read` | `RUNTIME_CONFIG_READ_TOKEN` | `runtimeConfig.readTokenSecret`, shared with the backend's `backend.runtimeConfig.readTokenSecret` |
| `cms-payload-backup` | `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `REGION` | `database.backup.credentialsSecret` |
| `cms-governance-db-ro` | `username`, `password`, `host`, `port`, `dbname` | Read-only login (`cms_governance_ro`) on the app database. It can `SELECT` the off-chain `budget_upstream_*` tables and, through the [app model grants](#app-models), the exposed columns of the app models; its sessions default to read-only with a 5 s statement timeout. It never gets chain tables: chain models come from the gateway ([spec](../docs/specs/cms-external-models.md)). Chart value `externalDb.secret`. Its `host` is `www-1694-cnpg-cluster-ro` (a replica) in production, which runs two app database instances, and `www-1694-cnpg-cluster-r` in Preview, which runs one: `-ro` has no endpoints without a replica. |
| `cms-payload-gateway` | `CARDANO_API_PROJECT_ID` | The CMS's own koios-gateway client key, separate from the backend's, so it can be revoked alone. Chart value `gateway.projectIdSecret`. The gateway accepts it once infrastructure MR !657 is deployed and the key is in that network's `koios_gateway_<network>_extra_client_project_ids` vault entry. |

Backups go to `s3://cms-payload-backups/<namespace>` on the in-cluster RustFS (`https://storage.2lovelaces.com`) while the B2 account is suspended. Each environment's RustFS user (`cms-payload-backup-<namespace>`) can write only its own prefix. This is not off-cluster. When B2 returns, provision a scoped B2 key, replace `cms-payload-backup`, and update `destination` and `endpoint` in both `PAYLOAD_OPS_VALUES` variables.

### External model views

Operators can browse models the app does not write, read-only, under **External models** in the admin ([spec](../docs/specs/cms-external-models.md)):

- **Chain:** governance actions, tallies, votes, DReps, delegation history, committee and treasury. They are read live from this network's koios-gateway on every request. Nothing is cached or copied. If the gateway can't answer, the view shows that the data is unavailable (`503 gateway_unavailable`), never old data.
- **Off-chain sync:** funding-cycle sources, proposals, results, recertifications and upstream votes, read from the app database through `cms_governance_ro`. That login can only `SELECT`.

Both are optional. In the Ops values, `gateway` needs `url`, `projectIdSecret` and `allowTo` together, and `externalDb` needs `secret` and `cluster` together. Each adds its own egress rule. The production profile refuses a gateway URL that names the other network. The routes accept only `GET`, and only the Operator role can use them.

### App models

Operators can browse every model in the app database as a read-only collection, grouped by area in the admin navigation ([spec](../docs/specs/cms-app-models.md)). The collections read the app database live through `externalDb`; they own no CMS tables. Secrets, contact details and unpublished text are withheld.

- **Grants:** each CMS deploy runs the `cms-payload-app-grants` Job, which limits `cms_governance_ro` to the columns that image exposes. It logs in as the app database owner through CNPG's `www-1694-cnpg-cluster-app` Secret, which the CMS pod never gets. A collection without its grant answers `503` with "Permission denied", and its list page is blank.
- **If the grants Job fails:** the deploy job fails and the CMS stays up. Read `kubectl -n <namespace> logs job/cms-payload-app-grants`. If it names tables or columns that are not in the app database yet, deploy the app, then retry the CMS deploy job. In production, deploy the app before the CMS when a release changes both.
- **To run them by hand:** `npm run -s app-models grants` prints the SQL. Run it on the app database as its owner.
- **After an app migration:** migrate an empty database, run `APP_MODELS_DATABASE_URL=<that database> npm run app-models snapshot`, and add any new table to `src/app-models/registry.ts`, withholding private columns. Then run `npx payload generate:types`.

### Account lifecycle

Payload signup and password-reset endpoints are disabled. An Ops user with approved `pods/exec` access provisions each staff member, rotates their password or changes their role using the same CLI. Use a password manager and pipe the password on stdin; never pass it in an argument. During revocation, the CLI deletes the account, invalidating sessions; repeat in every environment where the account exists. Audit grant/revoke requests in the operator change log; do not log the password.

```sh
kubectl -n voltaire-preview exec -i deploy/cms-payload -c payload -- \
  npm run account -- grant <staff-email> editor   # pipe the password into this command
kubectl -n voltaire-preview exec deploy/cms-payload -c payload -- \
  npm run account -- revoke <staff-email>
```

## App settings

Sign in as an operator and open **App settings** from the admin navigation. Review the current scope and published overrides, choose only registered controls, write a reason (never include credentials), and confirm the deployment. Saving creates an immutable proposal, not a live change. Review its before/after diff, confirm the scope again, and publish. A different operator must approve any proposal affecting a pause-only workflow or claim entry, and every production promotion. An intervening publish makes old proposals stale. To restore, enter an earlier revision number and review and publish the resulting proposal; rollback never rewrites history.

To observe propagation, set `runtimeConfig.observerService` to the backend Service name in `runtimeConfig.allowFrom.namespace`. The CMS samples one backend replica using the existing read token, with a two-second timeout. The page labels unobserved, stale, and pending state explicitly. The sample reports runtime resolver values, **not** behavior of consumers still on env, frontend-only settings, browser caches, or all replicas. Check those as part of the rollout. This observation path is optional and does not gate publishing.

To enable explicit promotion, generate an Ed25519 key pair through approved secret management. Set `runtimeConfig.promotionKeySecret` to a Preview Secret with `RUNTIME_CONFIG_PROMOTION_PRIVATE_KEY` and, separately, a production Secret containing **only** `RUNTIME_CONFIG_PROMOTION_PUBLIC_KEY`. Use PEM values. Do not copy the Preview signing key or its read token into production. Export the current published Preview change and import the signed text in production within 24 hours. Export refuses a change that touches any setting not available in production. Import applies only the keys that change touched onto the current production base; review the production diff before a different operator approves it. A Preview revision can only be promoted once. There is no cross-environment database or automatic inheritance.

## Backup and recovery

Use the [Payload rollout and recovery runbook](../docs/implementation/payload-rollout-recovery.html) for Preview-first acceptance, no-redeploy evidence capture, and production emergency access and approval gates.

- CNPG and Barman archive WAL and run a daily base backup to the CMS-only object-store path. Verify that the first scheduled backup succeeds and that WAL is archiving before allowing meaningful writes. Record the backup ID and recovery timestamp before migration or disaster recovery. A code rollback is safe only when the old image supports the current schema; never run destructive down migrations in place as a shortcut.
- Rehearse restore in a new private namespace with a new CNPG cluster name, a distinct session Secret, and read-only access to the source backup path. Follow [Barman Cloud recovery](https://cloudnative-pg.io/plugin-barman-cloud/docs/usage/#recovery): create a source `ObjectStore` in the restore namespace with the original `destinationPath`, set the new cluster's `bootstrap.recovery.source` to an `externalClusters` entry with plugin `barman-cloud.cloudnative-pg.io`, `barmanObjectName` matching that source store and `serverName` equal to the original cluster name. Set `bootstrap.recovery.database` and `owner` to `payload`; set the recovery target if drilling point-in-time recovery. Use a distinct destination and write credentials for any future backups of the restored cluster. Never register the restored cluster as a writer to the source. When managing a pre-restored cluster separately, run the matching CMS image privately with a dedicated credential for that target; do not point the primary release at it during the drill.
- Rotate the restored database/session secrets, revoke or reset copied staff accounts, and provision a restore-only operator and publisher. Verify the migration state, a known public slug and its exact projection, content and private settings history, and that source credentials/tokens cannot access the restored service. Keep the primary CMS and public app untouched. If a repair needs a cutover, Ops records the validated recovery point and obtains the promotion approval first.
- To verify outage independence, capture a public page and backend health response in Preview, make **only** the Preview CMS unavailable with Ops approval, then repeat both checks and restore CMS. No app rollout, flag change, or governance request is needed. The chart keeps the data and backup resources on app release removal; namespace deletion is **not** a recovery or rollback procedure.

## CIP-1694 workstreams

The migration imports the app’s bundled English workstreams as the first published revision. In the private Payload admin, open **CIP-1694 Workstreams**. Editors can update the structured JSON and **Save Draft**, then open **Preview** to check the saved content. Publishers can review the same preview, publish, and use **Versions** to restore a previously published revision. Operators do not have editorial access. Carrier slugs resolve against the app’s bundled catalogue; source links must use HTTPS. The CIP document, governance records and their metadata are not managed here.

For rollout, first deploy the CMS image and allow the same environment’s frontend pods under `workstreams.allowFrom` in the CMS chart. Set `WORKSTREAMS_CMS_ORIGIN` in the app’s frontend environment to the CMS ClusterIP origin (for example `http://cms-payload.voltaire-preview.svc.cluster.local:3000`). Do not create a public CMS ingress. Each server render of the learn page conditionally requests only `/workstreams/published`; publishing or restoring does not require an app restart or cache purge. The server falls back to the bundled copy if the CMS is disabled, unresponsive or returns invalid data. The existing per-locale page still identifies the workstreams as English content.

Build the image from the repository root with `docker build -f cms/Dockerfile .` so it receives the canonical frontend validator and bundled content. `npm run build` in the CMS copies these inputs before building; run `npm run sync:workstreams` first if invoking the Payload CLI directly from a fresh checkout.

## Local verification

Use Node `26.13.1`, Helm, `curl` and PostgreSQL client tools (not older than the disposable PostgreSQL test server). Run `npm ci`, `npm run build`, `npm run check`, and `sh tests/chart.test.sh`. With access to a **disposable** PostgreSQL fixture server, set `CMS_TEST_PG_HOST`, `CMS_TEST_PG_USER` and optional `CMS_TEST_PG_PORT`/`PGPASSWORD`, then run `sh tests/verify.sh` from `cms/`. The script provisions two fresh fixture databases, never overwrites existing ones, and verifies both HTTP auth and a logical backup restore. Tear down the fixture server when done. A live Kubernetes/Barman exercise is still required; a logical restore is not a test of WAL retention or object-store permissions.

## Site display

Sign in as a **publisher** and open **Site display**. Save Draft leaves the current public version unchanged; Publish takes effect on the existing deployment. Use the date-and-time fields and confirm the intended times in Preview. The notice starts at the start instant and disappears at the end instant. Supply English copy; incomplete translations fall back as a whole (including the link label), and the rendered notice identifies the fallback language. Notices contain plain text and may point only to the approved help or CIP-1694 page. No HTML, arbitrary notice URLs, or editable route paths are accepted.

Footer changes are limited to the named HTTPS fields and their approved hosts. Plain paths only; no queries, fragments, credentials or ports. Source code is limited to this project's approved pages. Blank fields inherit the built-in footer links; blank Support hides that optional link. GovTool, localized internal routes, auth, redirects, provider endpoints and chain settings are unchanged. Disable the notice and publish to remove only the notice; unpublish to remove all CMS overrides. Use version history to restore a previous document and publish it again after checking dates.

Ops enables the integration independently in each environment: set `siteDisplay.frontendNamespace` (and `frontendServiceLabel` if needed) in the private CMS release. In the matching app release’s existing `frontend_env`, set the server-only `CMS_SITE_DISPLAY_ORIGIN` (for example `http://cms-payload.voltaire-preview.svc.cluster.local:3000`). The public frontend reads only the fixed `/site-display` CMS projection server-to-server. Do not expose the CMS through public ingress or grant the app CMS account credentials. Neither chart enables this connection by default. Validate service names and namespace isolation in Preview before enabling production.

The frontend coalesces reads for up to 10 seconds per locale and replica; visible tabs poll every 30 seconds. Expect a healthy publish or rollback within roughly 40 seconds in a visible tab. An already rendered notice is removed at expiry without waiting for a poll. If the read fails, the site falls back to no notice and built-in links; public rendering and governance stay independent of CMS. Confirm the healthy target, unpublished isolation, same-deployment rollback, outage/recovery and unchanged pod/image identity in [#733](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/733).

### Deferred display settings inventory

| Setting | Owner and current consumer | Why it remains deploy-managed |
| --- | --- | --- |
| Public analytics enablement and public Fathom ID | Analytics / Privacy; analytics ConfigMap, frontend startup and `ClientAnalyticsWrapper` / `AnalyticsLoader` | A follow-up needs a validated provider ID, consent-gated loading on every transition, and disable/outage behavior that does not start tracking. This change does not alter analytics or consent. |
| Navigation labels and order | Frontend / Translations; localized navigation in the site header and footer | Follow-up needs a stable allowlist of route IDs, locale fallback, accessible ordering across widths and safe static defaults on invalid data. Routes themselves remain code-owned. |
| Operational caps | Ops / service owners; deployment and existing runtime controls, e.g. analytics history and chain-provider quotas | Not editorial. A follow-up must identify each runtime consumer and safe limits, accounting/scope, rollout and outage behavior before moving a cap. |
