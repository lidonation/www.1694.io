# Timeline chain repair (#445)

Started 2026-11-29T22:15:51Z. Base/target: release/2.0.0.

## Requirements and contract

| ID | Requirement |
| --- | --- |
| R1 | Audit both networks and indexer history, event identity, rollback, repeated registrations, automatic options and aliases. |
| R2 | Reconstruct transitions using canonical block/transaction/certificate order; retain none versus unknown and repeated departures. |
| R3 | Resumable, rate-budgeted replay; failed processing remains a durable retryable gap. |
| R4 | Snapshot observations are not dated chain departures or historical stake evidence. |
| R5 | Reuse vote replay; repair missing dates from chain evidence; preserve unplaced votes. |
| R6 | Durable source checkpoints and identity/count reconciliation; incomplete or rolled-back history cannot pass. |
| R7 | Both-network verification, source provenance and repair/rollback runbook. |

Locked boundaries: #444 owns per-delegator epoch stake and stake-change generation;
#446 owns site history; #447 owns aggregate/API completeness. This repair must not
advance an aggregate completeness marker. A watcher cursor is only a consumption
checkpoint, not evidence of source coverage.

Processing failures are keyed by source event ID (cascade on source rollback),
contain a bounded error category rather than provider payloads, and remain pending
until that same event succeeds. A failed batch cannot advance its cursor. Provider
deferral commits retry state through the existing staged-run transaction and
rate-budget mechanism; ordinary event failures use the same resumable deferral.

Snapshot departures are observations, not certificates. Preserve their observation
time and original payload separately; do not invent an epoch, slot or transaction.
A repeated departure observed by another snapshot is a separate observation.

## Sources consulted

Ticket #445 and all notes; related #330/#447/#321 and notes; scope boundary #444;
root AGENTS/CLAUDE/README/CONTRIBUTING, queue README, CI, current Timeline SQL,
implementation note 321, staged sync and vote provenance implementations, schema
migrations and Helm indexer deployment. Referenced `.claude` constitution/spec
files are absent in this checkout; no additional adjacent project guidance exists
in this disposable checkout. The ticket is the implementation specification.

Upstream inspected read-only: `voltaire/governance-indexer` main at
`2dc8433dabf7fe8f4948cd5c16116d18d7161e19`.

## Blocking source evidence (2026-11-29)

- Read-only Kubernetes context `qm-readonly@2l-contabo`: deployments exist in
  `voltaire` and `voltaire-preview`, both are intentionally configured with zero replicas, and neither has a pod with
  `app=governance-indexer`. Images configured are mutable `:latest` and `:dev`,
  respectively; no running image digest was available. This does not establish
  the deployed code revision, historical coverage, or that either source ran.
- Upstream `src/parser/mod.rs` increments `tx_index` only for recognized events,
  restarting in each transaction. This is neither block transaction index nor
  actual ledger certificate index. Key/script registration credentials share a
  legacy representation. Metadata-update and stake-deregistration certificates
  are not handled. Their absence cannot mean no event occurred.
- Historical sync uses CSV boundary ranges (`src/main.rs`, `slot_hashes.csv`);
  a completed configured range is not proof of first-registration coverage on
  both networks. Repeated registration and automatic-option boundary receipts
  are missing.
- PostgreSQL sink is idempotent by `(tx_hash,tx_index,event_type)`; rollback
  removes rows after a slot. Sink errors return Retry. Source progress/replay is
  not yet reconciled against independent identities or linked atomically to
  application coverage. A source rollback must also revoke downstream receipts
  and replay derived transitions; no aggregate sign-off is permitted.

Required upstream change before R1/R2/R6 sign-off: persist block hash and block
transaction index, actual certificate index and credential kind; emit metadata
updates and stake deregistrations; retain rollback-aware per-range source identity
manifests/checkpoints; replay from the first registration (earliest delegation for
an automatic option), including repeated periods. Supply tested image digests and
mainnet/Preview count-and-identity receipts. Do not use ingestion ID to guess the
missing canonical order. This MR does not modify or deploy that separate service.

## Implemented safeguards

- Failed processing persists `timeline_event_gap` and defers the same staged run;
  neither run completion nor the consumer cursor advances past it. Successful
  retry clears the gap. Source deletion cascades its gap; staged targets are
  re-read under a row lock, so a rolled-back target is not resurrected.
- New snapshot departures go into `timeline_snapshot_observation`, with a staged
  observation time and idempotent per-snapshot key. Repeated observations remain
  separate. Existing `synthetic-undelegation-*` rows remain verbatim for diagnosis
  and are excluded from Timeline pages and summary figures. No bulk migration
  backfills or rewrites the source table. The indexer's `total_stake: "0"` on
  delegation is not proof of historical stake; upstream evidence is still required.
- Existing vote replay now recovers missing transaction time from the matching
  containing block (hash and slot must match). Unknown dates stay null. After
  paged DRep replay, a staged, keyset-paged residual pass reuses `persistChainVote`
  for stored unplaced votes even if current provider pages omit them. An unresolved
  residual (no proposal provenance, unreadable or still-undated transaction) stays
  null and withholds the `drep-votes:last-success` marker, without clearing the
  API's unplaced count; the run still finishes so later votes keep ingesting, and
  the next run retries it. Provider budget deferral and database errors keep the
  run's existing semantics. This is not a second vote importer.

## Repair and verification runbook

These are human-operated commands, not deployment authorization. Use isolated
copies first. Run migrations before starting the changed queue. Keep the MR Draft
until the source blockers above and both-network reconciliation are resolved.

### Local regressions

Use Node 26.13.1 and pnpm 12.21.0. Point the test URL variables only at a disposable
PostgreSQL database (never a shared environment):

```sh
pnpm -C queue-backend install --frozen-lockfile
pnpm -C backend install --frozen-lockfile
pnpm -C queue-backend typecheck
pnpm -C queue-backend lint
pnpm -C queue-backend build
pnpm -C queue-backend test --maxWorkers=6
pnpm -C backend typecheck
pnpm -C backend lint
pnpm -C backend build
pnpm -C backend test --maxWorkers=6
pnpm -C backend test:e2e --maxWorkers=6 drep-timeline.e2e-spec.ts
```

Set `METRICS_TEST_DATABASE_URL` for PostgreSQL unit/integration tests and
`TIMELINE_TEST_DATABASE_URL` for the Timeline HTTP tests. Without the former,
PostgreSQL unit suites skip; a skip is not verification.

### Both-network source receipts

Set `PGSERVICE` to the appropriate operator-configured connection; no credentials
belong in this document or output. Set `ALIASES_JSON` to all independently verified
identifiers for the subject (one DRep or automatic option), and `SOURCE_REVISION`
to the tested immutable source revision/image digest. Repeat for a DRep with
multiple registrations and for each automatic option, on each network:

```sh
for NETWORK in mainnet preview; do
  export PGSERVICE="1694-$NETWORK"
  psql -X -qAt -v network="$NETWORK" -v aliases="$ALIASES_JSON" \
    -v source_revision="$SOURCE_REVISION" \
    -f queue-backend/scripts/timeline-chain-audit.sql > "$NETWORK-audit.json"
  psql -X -q -v aliases="$ALIASES_JSON" \
    -f queue-backend/scripts/timeline-chain-identities.sql > "$NETWORK-observed.csv"
  sha256sum "$NETWORK-audit.json" "$NETWORK-observed.csv"
done
```

The scripts expose observations/checkpoints, **never coverage**. Persist the JSON,
CSV, hashes, operator, subject/alias provenance, tested source revision and chain
point as reconciliation evidence for #447. No site-note existence is included.
An empty result, newest row, successful query or watcher cursor cannot prove the
first-registration boundary. The CSV intentionally labels the compressed index;
do not compare it to a ledger cert index as if they were the same scheme.

Independently replay/export the authoritative ledger over the full promised range.
After the upstream identity fix, reconcile actual block hash/slot, block transaction
index, certificate index and event kind (including metadata updates and stake
registration/deregistration); compare both counts and sorted identity sets. A
missing, extra, duplicate, partially paged, timestamp-unplaced or unproved event
prevents sign-off. Delete one event in an isolated copy and demonstrate rejection.
These authoritative exports and both-network receipts are **not available in this
run**; no successful reconciliation is claimed.

### Restart and rollback

1. Stop only the affected consumers before operator repair; retain the same
   BullMQ job's `cardanoRunId` and `cardano_sync_run`/`cardano_sync_stage` rows.
   Resume the delayed job after the provider/event fault is repaired. Do not mark
   a run finished or delete its gap manually to make a dashboard green.
2. For legacy skipped failures, reprocess from the beginning only after corrected
   canonical source history is available. Back up the affected source, derived
   events and checkpoint; set `timeline_watcher_last_id` to the selected safe
   ingestion checkpoint with consumers stopped. This is replay scheduling only,
   not canonical ordering or a coverage boundary. It is not performed by this MR.
3. On chain rollback, let the source remove invalidated rows, revoke every
   affected source receipt, replay from the retained canonical chain point and
   rebuild derived transitions. New source IDs must remain monotonic; do not reset
   the event sequence. The staged watcher re-reads rows and skips removed ones;
   its gap foreign key cascades source deletion. This alone does not implement
   the upstream/downstream coverage revocation still blocked under R6.
4. Before reverting the migration, stop these workers and export new snapshot
   observations. `down()` refuses to discard them; do not recreate synthetic
   ledger certificates. Retain any active processing-gap evidence separately.

## Acceptance state

R3/R4 and local R5 safeguards are implemented and locally testable. R1 is audited
but **blocked** on deployed revisions and authoritative both-network replay.
R2 remains **blocked**: the existing ID-based transition derivation is not signed
off and cannot be repaired faithfully from the incomplete source alone. R6 has
observed diagnostic/checkpoint exports, but canonical identities, coverage
receipts and rollback reconstruction remain **blocked upstream**. R7 includes the
runbook; both-network live receipts remain **blocked**, not passed. No first-
registration completeness assertion is added, and #445 must remain open.

### Local verification limitations

The backend contract e2e run passed 58 tests across activity, note access, profile
notes and Timeline; its aggregate command also discovers the pre-existing fully commented-out
`test/drep-claim.e2e-spec.ts` and exits nonzero with "No test suite found". That
unrelated fixture was not edited. Full AppModule smoke tests require a seeded
application database/Redis and were not represented by this isolated contract
harness. Frontend code is unchanged and its suite was not run. Remote CI is not
checked. Manual deployment jobs are `app-preview` and `production`; neither was
triggered. Do not run either while the source completeness blockers remain.

GitNexus resolved the watcher class and delegator-sync blast radius as LOW; newer
vote/Timeline SQL symbols were absent from the shared index. Its remote
`detect_changes` cannot see this credential-isolated checkout, so its empty result
is not proof of scope. Local diff/caller searches, OCR rule selection and the
package checks are the review evidence for these files.

## Local review receipt

OCR 1.13.13 selected 20 changed files; all 20 were reviewed, including its excluded
test files. The review removed a nested ternary, retained snapshot writes in
1,000-row batches rather than one query per departed address, and prevented a
nullable site-event transaction from being filtered out as a snapshot. No new
patch-level findings remain. The acceptance blockers above remain open and are
not reclassified as passing tests. Formatting, types, lint (warnings, no errors)
and builds passed for backend/queue; 894 backend and 189 queue tests passed with
PostgreSQL enabled. The audit JSON and identity CSV commands were executed on an
isolated PostgreSQL fixture; they returned unverified diagnostics and excluded
snapshot identities as intended. No remote CI, remote import or deployment ran.
