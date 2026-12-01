# Governance action facts (#412)

Storage/sync contract for UI Build 11.1. Base and target: `release/2.0.0`.
The list, record and votes APIs/UI remain in #413–#415. This supplements
[governance actions §11](ui-ux/14-governance-actions.md).

## Requirements and contracts

- R1: `proposal_withdrawals` has `(proposal_id, stake_address)` as its key,
  `amount_lovelace` as bigint/string, and `is_script` from the decoded reward
  credential. `proposals.withdrawal_total_lovelace` is nullable bigint/string;
  non-treasury actions have no recipients and a null total. A complete treasury
  read sums with bigint, including zero, and replaces recipients atomically.
- R2: `proposals.submission_epoch` comes from the submission transaction's block,
  not from wall time or an epoch-duration formula.
- R3: `governance_epochs(epoch_no, start_time, end_time)` stores Blockfrost epoch
  boundaries for every referenced available epoch. Each missing epoch is read at
  most once per durable run. Future epochs unavailable from the provider remain
  absent, never extrapolated from mainnet. Each deployment indexes one network.
- R4: `proposal_metadata.anchor_check` is nullable for old/unexamined rows, then
  `match`, `mismatch`, or `unreachable`. Check Blake2b-256 on original bytes,
  including Blockfrost metadata bytes (hex), never reserialized JSON. A mismatch
  is not published as validated metadata; successful fetch with invalid JSON
  retains its hash result and records a parse error. Provider deferral is not
  evidence of an unreachable file. Existing successful rows are checked once,
  and a hash-matched file is never refetched, even when it is not a JSON object.
- R5: `cardano_sync_run.finished_at` records completion. A separate
  `cardano_sync_completion(scope, epoch, finished_at)` retains the last successful
  `proposals-sync:all` completion while the next run replaces the run row.
  Epoch and completion are committed in the same transaction as the completed
  proposals pass; failures/deferrals cannot publish a new completion.
- R6: Index `block_time`, `expiration_epoch`, `withdrawal_total_lovelace`.
- R7: Explicit `proposals-sync --backfill` processes stored actions in key order,
  including enacted, expired and dropped actions. It uses a separate durable run
  scope, does not claim normal-sync freshness, and resumes staged work after
  quota deferral. No remote reads in migrations or startup backfill.
- R8: All new Blockfrost calls use `executeWithFallback`, the shared request
  budget and staged responses. Retain the 50-dispatch chunk bound. Migrations
  are reversible and preserve existing proposal/metadata rows; entity/DDL
  copies in independently built packages are tested for parity.

## Source decision and provenance

Read ticket #412 and all its notes, design #361, dependent #413–#415 and notes,
root README/CONTRIBUTING/AGENTS/CLAUDE, package READMEs, CI, existing quota/run
and migration patterns, stack decisions, and the governance actions spec.
The referenced `.claude/docs` constitution/spec templates are absent from this
clean clone; `.spec` and directory-specific agent files are absent as well.
No external local plan was supplied. The ticket and merged spec define scope.

Blockfrost OpenAPI (`blockfrost/openapi`, `openapi.yaml`, consulted 2026-12-01)
explicitly specifies a paginated per-proposal `/withdrawals` array with
`stake_address` and string `amount`. Proposal `governance_description` is
untyped. Use the complete paginated endpoint, not guessed JSON shapes. The
current manual metadata helper discards mismatches; keep this trust boundary.
A live comparison against Blockfrost is unavailable without an authorized
Blockfrost credential: retain that acceptance gate rather than claiming one.

## Rollout

Apply the canonical backend migrations once to the shared database before the
queue image starts. The queue package contains identical migrations for
independent deployments, not a second set to run on the same database.
The schema migration is transactional. The separate sort-index migration runs
outside a transaction with concurrent index builds; the API/CLI migrators use
`migrationsTransactionMode: each`. An independent migrator must also use `each`
(or `none`), never `all`. A failed concurrent build is dropped and retried.
Do not enable schema synchronization. Explicitly enqueue the backfill after
migration and deployment. Use the existing quota configuration without raising
limits. Enqueue with `pnpm --dir queue-backend job:trigger proposals-sync --backfill`.
The flag is accepted only for `proposals-sync`, never the `all` trigger.
Re-enqueueing backfill is idempotent and skips completed fact rows. Verify stored recipient sums,
script credentials, submission/epoch dates and completion on Preview first.
