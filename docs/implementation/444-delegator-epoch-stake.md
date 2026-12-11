# Delegator boundary stake (#444)

Started 2026-11-30T04:11:33Z; target release/2.0.0.

## Requirements / contract

- R1: Store per-address, per-target boundary controlled stake including rewards as bigint, including automatic options; explicit complete per-target epoch markers.
- R2: Derive an event only from two complete adjacent boundaries and proven uninterrupted delegation to the same target; both >=1% and >=1,000 ADA, exact signed delta and after balance.
- R3: Serve stake changes under Delegations, bundle/count raw events, exclude them from joining/leaving figures; nullable transaction reference.
- R4: Page completeness requires all covered boundaries and their predecessors; missing rows never mean zero. Incomplete inputs produce no events.
- R5: Authoritative newest-first resumable, budgeted history from first registration on both networks without starving other syncs.
- R6: Preview hand comparison against the authoritative boundary source.

## Sources consulted

Ticket #444, all notes and linked #321/#329/#337/#441/#447, chain repair #445;
AGENTS.md, CLAUDE.md, CONTRIBUTING.md, README.md, CI, current timeline SQL,
#321/#445 implementation notes, spec 07 sections 4/16, existing DRep epoch
snapshot ingestion, request budget and staged sync patterns. No .claude
constitution/spec or .spec directory exists in this isolated checkout or its
project parent. This ticket and this explicit contract supply the scoped spec.
GitNexus cannot resolve current timeline symbols; local caller inspection covers
loadDRepTimeline -> GovernanceService.getDRepTimeline and timelineRecordSql's two
count/page uses. Remote graph results are not local diff evidence.

## Source audit / blockers

On 2026-11-30 downloaded both https://api.koios.rest/koiosapi.yaml and
https://preview.koios.rest/koiosapi.yaml. /account_history is deprecated;
/account_stake_history and account_history schemas explicitly return pool
active_stake, pool_id and epoch_no. /drep_delegators gives current total balance
and the epoch of delegation, not historical boundary balances. Neither proves
historical controlled stake or complete historical membership.
Blockfrost OpenAPI https://raw.githubusercontent.com/blockfrost/openapi/master/openapi.yaml
/accounts/{stake_address}/history returns active_epoch, amount and pool_id.
Current controlled_amount is not historical evidence. No provider request is
made to ingest these incompatible figures, so no quota is consumed or bypassed.
Published Koios specs document pagination up to 1,000 records; numeric account-
specific request quotas were not verified and must be established before an
adapter is enabled. No gateway extension proving boundary semantics was found
in the project API consumer; a compatible generic schema is not such proof.

Forward polling of many current balances is also not an atomic boundary snapshot;
it cannot recover earlier boundaries or uninterrupted delegation. R5/R6 remain
blocked on an authoritative ledger-boundary exporter, historical membership and
transition evidence, rate limits and both-network receipts. A trusted atomic
snapshot ingestion boundary can be implemented and fixture-verified, but it is
not an autonomous source/backfill implementation or production acceptance.
Do not enable a fabricated producer, label pool active stake as DRep stake, or
mark this ticket complete. Keep the MR Draft and issue unchanged.

## Implementation and decisions

The `delegator-stake-epoch` queue is an internal trusted-export ingestion boundary,
not an enabled provider sync. `DelegatorStakeEpoch` in queue-backend requires the
network, canonical target, epoch boundary time/slot/hash, source revision/evidence,
independent membership/control totals and explicit uninterrupted-delegation flags.
`DREP_SNAPSHOT_NETWORK` must explicitly match the deployment database's network;
reward account network tags are checked. Legacy target IDs normalize to CIP-129.
The whole manifest is validated before the transaction; its fingerprint, sorted
by code unit so it never depends on the runtime locale, makes identical retries
idempotent and rejects conflicting completed imports. Invalid payloads, a
database holding another network and conflicting completed imports fail the job
permanently (BullMQ `UnrecoverableError`, no retry); database errors stay retryable.

A per-target marker, bigint members and derived events commit atomically. A SQL
completion trigger recomputes only the affected adjacent pairs, including the
newer pair when backfilling newest-first. Events have their own indexed table,
not forged transaction hashes in drep_timeline_event, so `stake_change` is in the
shared response contract but not in the drep_timeline_event entity. The event
query unions this source. The API reads entries and page-specific stake coverage
in one SQL snapshot, and only for the signed-off snapshot network: the same
`DREP_SNAPSHOT_NETWORK` rule as the DRep epoch distribution read (Preview, or
mainnet with `DREP_EPOCH_SEMANTICS=closing_epoch`). Otherwise no stake change is
served and the page reports stake changes unavailable. The 1,000 ADA and 1% floors
are frozen in the migration's trigger; changing them needs a new migration.
Joining/leaving figures still read only delegation/undelegation certificates.

Both adjacent complete markers are required, including a predecessor for the
first displayed boundary. Unknown or absent predecessor evidence stays
unavailable rather than assuming a pre-registration zero. A prior zero balance
has no defined percentage denominator, so it conservatively emits no percentage-
thresholded change. A member marked non-continuous emits none even if the target
matches at both ends (leave-and-rejoin). Continuous is an exporter attestation
backed by transition evidence, not inferred from current membership.

Completion revocation removes derived events for this and the following boundary;
deleting either boundary cascades its derived events and members. No automatic
chain rollback consumer is installed: the authoritative exporter/repair operator
must invalidate affected markers before replay. This remains part of R5's source
integration blocker. Never treat the durable schema as proof that a source exists.

## Runbook and verification

Use an isolated PostgreSQL database for all test URL variables below. From the
repository root, install each package with `pnpm install --frozen-lockfile` inside
that package. Tested on Node 26.13.1 and pnpm 12.21.0, PostgreSQL 17.12.

```sh
pnpm --dir queue-backend exec vitest run --maxWorkers=6
pnpm --dir backend exec vitest run --maxWorkers=6
pnpm --dir backend exec vitest run --config test/vitest-e2e.config.mts --maxWorkers=6
pnpm --dir frontend exec vitest run --maxWorkers=6
pnpm --dir backend exec tsc --noEmit
pnpm --dir queue-backend exec tsc --noEmit
pnpm --dir frontend typecheck
pnpm --dir backend lint
pnpm --dir queue-backend lint
pnpm --dir frontend lint
pnpm --dir frontend format
pnpm --dir backend build
pnpm --dir queue-backend build
pnpm --dir frontend build
```

The PostgreSQL suites use METRICS_TEST_DATABASE_URL; HTTP suites additionally use
TIMELINE_TEST_DATABASE_URL, ACTIVITY_TEST_DATABASE_URL and NOTES_TEST_DATABASE_URL.
Final unit totals: queue 223, backend 914, frontend 2,088 passing. Backend HTTP:
65 passing including 21 timeline checks. Full E2E commands still fail: backend
and queue app-bootstrap hooks time out (unconfigured full app services/raw enum
loading), and the entirely commented backend drep-claim file has no suite. These
same failures reproduce on unchanged fd8128939eef6ed86b14596481f6a15117a1ac7b.
No tests were disabled or weakened. Formatting, types and builds pass; lint has
zero errors, inherited warnings, none in the touched files. Local runs used at
most six test workers, reduced to three during concurrent frontend build.

The inventory command below was executed with an isolated fixture schema and
returned first boundary 4, then missing epochs [10,8,7], excluding completed 9.
The inventory also lists the boundary before the first one (here epoch 3), since
page coverage needs both adjacent boundaries; the exporter proves it, empty if so.
The retained SQL integration test additionally covers repeated registrations,
automatic-option first delegation and resuming after completion. It is an
inventory of stored history only, not proof of earliest authoritative registration.

```sh
cd queue-backend
psql "$DATABASE_URL" -v network="$CARDANO_NETWORK" -v drep_id="$DREP_ID" \
  -v aliases="$DREP_ALIASES" -v current_epoch="$CURRENT_EPOCH" \
  -f scripts/delegator-stake-backfill.sql
```

DREP_ALIASES is a JSON array of the exact legacy/canonical target aliases. Repeat
separately for mainnet and Preview only after source coverage is proved; no live
network reconciliation receipt is claimed here. No new provider calls, scheduler,
remote jobs, migration, deployment or indexer changes were executed.

Adversarial review applied OCR 1.13.13 rules to all 18 changed files, including the
three default-excluded tests. No unresolved implementation findings in the
completed scope. Source/backfill/live acceptance and baseline full-app E2E remain
blockers, not a clean end-to-end completion claim. GitNexus's change detector
cannot access this isolated checkout; local diff and callers were reviewed instead.
The referenced design upload returned HTTP 404; the ticket and current spec define
the backend acceptance. GitLab autoclose_referenced_issues=true; only a non-closing
Refs reference is used, never a risky explicit closing/development association.
Remote CI is not checked. Manual rollout jobs app-preview and production remain
untouched and must not be run for this Draft. The indexer deployment jobs and
external source repair belong to their own approval/rollout, not this run.
