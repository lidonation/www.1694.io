# Per-address chain delegation history (#455)

Base/target release/2.0.0. The ticket is the implementation specification.
AGENTS, CLAUDE, README, CONTRIBUTING, specs 03/07, Impact spec 07 section 21,
implementation notes 322/445 and drep-epoch-stake apply. Referenced .claude
constitution/specs and .spec are absent in this isolated checkout and parent.

## Requirements

- R1: read all vote delegations (human and automatic) and stake deregistrations
  in canonical slot/transaction/certificate order, retaining tx, index, time,
  epoch and slot. No Conway cutoff; no deduplication by target.
- R2: store certificates plus per-address/network complete-through-block receipt
  atomically. Never infer coverage from legacy Timeline observations.
- R3: derive real delegation periods; the next delegation or deregistration ends
  each period. An unconfirmed open end remains unusable. A deregistration is a
  boundary, not a fourth delegation period in the ticket's A/Abstain/B example.
- R4: update backend/frontend contracts together: complete coverage and
  never_delegated only for a complete empty vote-delegation history. Failures
  return unknown; direct DRep queries remain not_applicable.
- R5: fetch lazily, reuse a fresh receipt, refresh on a changed current target
  or expiry (also catches same-target redelegations/rollbacks); bound pages,
  rows, time, pool and concurrent reads. No all-chain backfill.
- R6: retained unit/service/PostgreSQL tests and documented cold cost/rollout.

## Source decision and locked contract

The bundled Koios OpenAPI account_updates/account_update_history describes
`delegation_drep` and deregistration but omits target and certificate index.
It cannot establish the required identities/order. No deployed gateway endpoint
was inspected or presumed. Use the ticket-authorized db-sync fallback, separate
from application DB and Blockfrost, with explicit full-history operator gate.
Reuse DRep alias normalization from #441; #445's indexed events lack certificate
order/complete history and cannot establish this receipt. No third indexer.

`ChainCertificate`: tx_hash, cert_index, tx_index, slot, epoch, timestamp,
event_type (delegation/deregistration), nullable drep_id/chain_id.
`ChainHistory`: certificates plus network, block hash/slot, checked time.
A full read uses one read-only repeatable-read db-sync transaction. More than
10,000 certificates or missing/invalid fields fails the whole receipt. Local
replacement is atomic under a per-address transaction lock. Source credentials
never enter application rows or logs.

No live database inspected; no Preview addresses checked. Both-network source
retention, schema, freshness and Preview acceptance remain rollout gates.

## Implementation verification

Source, storage, periods, shared module wiring and API contract implemented.
Source tests are recorded db-sync-shaped fixtures plus actual PostgreSQL schema
fixtures, not responses captured from a live source. SQL tests cover canonical
same-transaction order, repeated targets, epoch zero, real deregistration,
atomic receipt rollback, warm reuse, and migration up/down. Store unit tests also
cover changed targets, expiry, failure, in-flight coalescing and the 32-read cap.

Final local Node 26.13.1 / pnpm 12.21.0 runs, max six test workers, suites sequential:
backend 1,012 passing (including disposable PostgreSQL via METRICS_TEST_DATABASE_URL),
frontend 2,259 passing, queue 223 passing. Package type checks/lints pass, with
existing warnings retained. Backend Nest/production and queue builds pass.
Frontend production build runs separately with a loopback API URL and network 0;
this validates compilation/prerendering, not live API or chain compatibility.
Full backend HTTP command: 81 tests pass; pre-existing empty drep-claim suite and
AppModule health bootstrap timeout without configured app/Redis remain blockers.
The introduced DrepModule dependency-resolution error was corrected by importing
VoterModule instead of redeclaring VoterService; a retained module test covers it.
No test was skipped or weakened to hide either baseline HTTP blocker.

Inline lido-pr review used OCR v1.13.13 project rules and manually reviewed excluded
tests/env files. One critical wiring defect and two minor defects (nested ternary
rule violations and a malformed-certificate test that failed at the wrong layer)
were corrected. The shared GitNexus connector sees a different checkout: its
empty detect_changes result is not validation of this isolated branch. Manual
full diff/caller review supplies that check. No remote CI, deployments or manual
pipeline jobs were triggered or watched. No issue label/assignee was changed.
