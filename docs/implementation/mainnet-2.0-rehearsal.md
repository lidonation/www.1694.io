# Mainnet 2.0 database rehearsal

## Evidence

On 2026-12-04, the completed mainnet CNPG backup `20261204T034507`
(consistent at 03:54 UTC) was restored to an isolated PostgreSQL 19 instance.
WAL was replayed to the backup's first consistent point. The source backup was
not modified, and no application workers were connected to the restore.

Release commit `2df9fc2b` contained 58 migrations. With the datasource lifecycle
fix in this change, the production-compiled TypeORM CLI applied all 30 pending
migrations to the restored database; a second run reported no pending migrations.
The 28 existing migration records remained. Before and after, the restored
copy contained 1,725 DReps, 166 proposals, 31,064 proposal votes and 599,268
timeline events. This is a point-in-time migration check, not evidence that
later production writes or another release commit have been tested.

The initially unpatched CLI failed with `CannotConnectAlreadyConnectedError`:
the configuration initialized the datasource before TypeORM's CLI tried to
initialize it. The backend init script now propagates migration failures, and
new queue pods wait for the backend image's entire migration list to be applied.
The wait was checked against both an empty disposable database and the migrated
restore. A successful wait does not certify historical source coverage.

## Remaining launch gates

- Take and verify a fresh backup, and rehearse the final release commit against
  a fresh restore. The release branch can advance after this check.
- Coordinate deployment so only one backend migration runner operates at a
  time, and drain old queue workers before migration. The queue init gate
  controls **new** pods; it does not stop old replicas or serialize multiple
  backend migration runners. Verify migration and backend readiness before
  bringing the new queue online. Do not run concurrent deployment jobs.
- Review old/new application compatibility, lock duration, rollback and restore
  procedures, and validate them in Preview before authorizing production.
- Reconcile stalled governance and timeline ingestion and independently verify
  freshness. The backup's existing votes had no stored voting power or chain
  position, and the new vote-history, source-coverage, treasury-history and
  DRep-analytics tables were empty immediately after migration. Do not treat
  missing history as zero or claim complete historical coverage.
- Establish and verify the read-only mainnet db-sync source, network, full
  history and capacity before enabling dependent voter/treasury features. See
  [treasury history](476-treasury-history.md) and the relevant feature runbooks.
- Verify provider quota allocations, queue progress, backup restoration,
  feature configuration and mainnet API/UI smoke checks as part of the normal
  production release process. No production deployment was performed here.
