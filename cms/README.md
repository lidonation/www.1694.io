# Private Payload CMS

This Helm release runs alongside the 1694.io app, not inside the public frontend release. The app does not import it, use its database, route to it, or wait for it. The one exception is opt-in: when runtime settings are enabled, backend pods poll a token-protected endpoint and keep the last validated revision, so the CMS is still not a request dependency (see [runtime settings](../docs/implementation/runtime-config.md)). Votes, tallies, wallets, signing and certified results are not CMS collections. The operator-only handoff note is a versioned private record, not a feature flag; runtime settings live only in the append-only `runtime-config-revisions` collection.

## Access boundaries

| Role | Editorial drafts | Publications | Operations settings | Accounts |
| --- | --- | --- | --- | --- |
| Editor | Read, write, restore | Read current | None | Own profile read only |
| Publisher | Read and review | Read, write, restore | None | Own profile read only |
| Operator | None | None | Read, write, restore; publish runtime settings revisions (append-only) | Own profile read only |
| Anonymous | None | Projected `slug`, `title`, `body` via `/published/<slug>` only | None | None |

A publisher reviews the draft and saves the published copy under the same slug in Publications. Distinct storage prevents editorial writes from changing the published copy. This is the foundation, not the workstream or site-notice workflow. All three are private collections. The projected read has no draft/history mode and does **not** make the Service internet-facing.

## Preview installation and promotion

1. Ops confirms Cilium NetworkPolicy enforcement, DNS labels, CNPG and Barman Cloud plugin CRDs, the image registry pull configuration and the namespace. Use `voltaire-cms-preview` for Preview and `voltaire-cms-production` for production, never the existing app namespace. Confirm CNPG image, storage class, backup endpoint and bucket policy with Ops. Give each environment a dedicated bucket or scoped prefix, credentials restricted to its own prefix, off-cluster retention and alerts on stale/missing base backups or WAL. The chart appends the namespace to the configured destination.
2. Provision a namespaced session Secret with key `PAYLOAD_SECRET` (unique random value, at least 32 characters) and a backup Secret with `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `REGION`. Use the platform secret manager; never put secret values in Helm values, app env files or CI logs. CNPG creates a separate app-owner credential (`<release>-payload-db-app`) for the database `payload`; it does not use or inherit governance access.
3. Run the independent `build_payload` manual job from an approved `dev` or `main` commit. Copy its immutable `:<commit>@sha256:<digest>` reference to the reviewed CMS values file. Set `enabled`, `environment`, `image`, `sessionSecret`, and the backup destination, HTTPS endpoint and credential Secret name under `database.backup`. Render and review `helm template`; then Ops runs `helm upgrade --install cms cms/chart --namespace voltaire-cms-preview -f <reviewed-preview-values> --wait --timeout 15m`. Secrets must already exist. The app uses one replica and a Recreate strategy because its init container runs committed migrations before accepting traffic. A migration failure leaves only the CMS unavailable. Check init container logs, readiness and Barman backup success; do not override the migration gate.
4. Allow authorized staff only through a Kubernetes RBAC-scoped, loopback-only `kubectl -n voltaire-cms-preview port-forward svc/cms-payload 3000:3000`; use `http://localhost:3000/admin`. Give staff permission to port-forward in this namespace only, not to read Secrets or exec into pods. The default chart has no ingress and denies all ordinary pod ingress to CMS. Verify it from an unauthorized namespace. For an approved private proxy later, require TLS, MFA and allowlisted ingress, and test that there is no direct network bypass. Do not bind a port-forward to a public interface.
5. Ops must confirm the hosting and organizational identity integration before any production install. The current fallback is individually provisioned local Payload accounts over private access, not organizational SSO. Approve an identity integration or explicitly approve a temporary local-account exception with an offboarding owner before enabling production. Never use public signup. Repeat Preview isolation and recovery checks before promoting the exact image digest.

### Account lifecycle

Payload signup and password-reset endpoints are disabled. An Ops user with approved `pods/exec` access provisions each staff member, rotates their password or changes their role using the same CLI. Use a password manager and pipe the password on stdin; never pass it in an argument. During revocation, the CLI deletes the account, invalidating sessions; repeat in every environment where the account exists. Audit grant/revoke requests in the operator change log; do not log the password.

```sh
kubectl -n voltaire-cms-preview exec -i deploy/cms-payload -c payload -- \
  npm run account -- grant <staff-email> editor   # pipe the password into this command
kubectl -n voltaire-cms-preview exec deploy/cms-payload -c payload -- \
  npm run account -- revoke <staff-email>
```

## Backup and recovery

- CNPG and Barman archive WAL and run a daily base backup to the CMS-only object-store path. Verify that the first scheduled backup succeeds and that WAL is archiving before allowing meaningful writes. Record the backup ID and recovery timestamp before migration or disaster recovery. A code rollback is safe only when the old image supports the current schema; never run destructive down migrations in place as a shortcut.
- Rehearse restore in a new private namespace with a new CNPG cluster name, a distinct session Secret, and read-only access to the source backup path. Follow [Barman Cloud recovery](https://cloudnative-pg.io/plugin-barman-cloud/docs/usage/#recovery): create a source `ObjectStore` in the restore namespace with the original `destinationPath`, set the new cluster's `bootstrap.recovery.source` to an `externalClusters` entry with plugin `barman-cloud.cloudnative-pg.io`, `barmanObjectName` matching that source store and `serverName` equal to the original cluster name. Set `bootstrap.recovery.database` and `owner` to `payload`; set the recovery target if drilling point-in-time recovery. Use a distinct destination and write credentials for any future backups of the restored cluster. Never register the restored cluster as a writer to the source. When managing a pre-restored cluster separately, run the matching CMS image privately with a dedicated credential for that target; do not point the primary release at it during the drill.
- Rotate the restored database/session secrets, revoke or reset copied staff accounts, and provision a restore-only operator and publisher. Verify the migration state, a known public slug and its exact projection, content and private settings history, and that source credentials/tokens cannot access the restored service. Keep the primary CMS and public app untouched. If a repair needs a cutover, Ops records the validated recovery point and obtains the promotion approval first.
- To verify outage independence, capture a public page and backend health response in Preview, make **only** the Preview CMS unavailable with Ops approval, then repeat both checks and restore CMS. No app rollout, flag change, or governance request is needed. The chart keeps the data and backup resources on app release removal; namespace deletion is **not** a recovery or rollback procedure.

## Local verification

Use Node `26.13.1`, Helm, `curl` and PostgreSQL client tools (not older than the disposable PostgreSQL test server). Run `npm ci`, `npm run build`, `npm run check`, and `sh tests/chart.test.sh`. With access to a **disposable** PostgreSQL fixture server, set `CMS_TEST_PG_HOST`, `CMS_TEST_PG_USER` and optional `CMS_TEST_PG_PORT`/`PGPASSWORD`, then run `sh tests/verify.sh` from `cms/`. The script provisions two fresh fixture databases, never overwrites existing ones, and verifies both HTTP auth and a logical backup restore. Tear down the fixture server when done. A live Kubernetes/Barman exercise is still required; a logical restore is not a test of WAL retention or object-store permissions.
