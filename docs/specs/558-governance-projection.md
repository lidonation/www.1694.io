# Preview governance read experiment (#558)

**Status**: Retired 2026-12-19. ClickHouse is not used as a gateway analytics store; see
lidonation `docs/adr/0002-retire-dbsync-clickhouse.md`. The evidence files under
`experiments/governance-read/` were removed with it and remain in git history.

## Contract locked before implementation

Target: `release/2.0.0`. Opt-in CLI only, using #557's durable inbox and canonical
shadow checkpoint; never register a worker, live entity, migration or production store.
The node is authoritative. PostgreSQL is the transactional starting candidate; every
summary and columnar generation is disposable. Raw ClickHouse events are not canonical.

The shadow's existing proposals, votes, DRep certificates, vote delegations and committee
certificates are the normalized history. A rollback removes their block by cascade in the
same transaction as the journal/checkpoint. Additional indexed views must preserve that
boundary. A summary refresh publishes its checkpoint and all materialized views atomically.
A columnar snapshot publishes a complete immutable generation only after all facts arrive;
a failed rebuild must not make a partial generation queryable. Readers pin a generation.
A rebuild is a supported recovery method, not a claim of incremental throughput.

### Requirements and slices

- R1: map all supported governance families, preserve exact lovelace, anchors, identifiers,
  indexes and chain position (reuse #557; add mapping coverage).
- R2: indexed temporal joins: latest delegator → DRep → latest vote → proposal **at the
  requested canonical slot**; redelegation timeline; recursive prior-action lineage.
- R3: distinguish observed current state from history, voting power and lifecycle. Missing
  data stays unavailable, not zero. No metadata fetching on the chain ingestion path.
- R4: indexed PostgreSQL, transactional materialized summaries, isolated ClickHouse facts;
  same-point answer gate including duplicate, rollback, reapplication and rebuild tests.
- R5: premeasurement targets, provenance, parameters, cache/concurrency/growth methodology.
- R6: raw measurements, query plans, latency/throughput/resources/lag/storage/build/rebuild,
  transactional impact and cost, with incomplete measurements explicitly identified.
- R7: independent coverage/records at a documented Preview range and #556 prerequisite.
- R8: focused durable tests for multi-vote/proposal, certificate variants, large amounts,
  temporal paths, missing links/cycles and rollback/reapplication.

### Relationship semantics

1. Which proposals did the DRep currently delegated to by credential C vote on at slot S?
   Choose C's last delegation at/before S, then each matching DRep's last vote per action
   at/before S. This is **current delegate's observed voting history**, not proof C was
   delegated when the vote was cast, nor C's voting power. Preserve missing proposal links.
2. How did C redelegate over the observed range? All canonical certificates ordered by
   slot, transaction index, within-family ordinal; no initial state inferred before start.
3. What prior governance actions does action A reference? Traverse typed `prevActionId`
   references, terminate at missing links/cycles/depth bound; no graph extension or PG beta.

DRep identifiers distinguish key and script credentials. Stake **credential hashes** are
not stake addresses: Adder v0.47 omits stake credential kind, so collisions cannot be
resolved and stake-address questions are blocked until independently enriched. Certificate
ordinals are within-family, not original certificate indexes. Unknown kinds stay unknown.

### Premeasurement lab protocol (proposed, not stakeholder-approved)

No approved SLO/cost budget was supplied in the question window. These are exploratory
lab targets, not acceptance promises: 4 concurrent readers; p95 ≤250 ms, p99 ≤1000 ms;
summary/columnar freshness ≤30 s; PostgreSQL ≤2 CPU/512 MiB, ClickHouse ≤2 CPU/1 GiB,
≤2 GiB data per store; lab rebuild ≤60 s; transactional p95 regression ≤10%.
A production recommendation is blocked without approved targets and representative data.

Use a disposable local PostgreSQL 17 and a pinned ClickHouse version. First run the
hand-verified small fixture for answer equality, then clearly labelled seeded growth data
at 1x and 10x. Fix query parameters, chain slot/hash, reader concurrency and iteration count
in the output. Warm: five untimed executions then timed samples. Cold: restart **owned**
server(s) between samples; never call an untimed first query “cold” or flush shared OS cache.
Cache-cleared OS tests, concurrent live ingestion, representative Preview histories,
independent provider reconciliation and in-cluster #556 runs remain incomplete unless
actually measured. Synthetic timing is harness validation, never mainnet capacity.

### Sources and missing guidance

Read ticket #558 and all notes (only system notes), no linked issue relations/wiki pages;
#556/#557 and merged !846; README, CONTRIBUTING, AGENTS, CLAUDE, queue README,
CI config, current governance service/repository/workers/entities and #557 spec/code.
CLAUDE's `.claude/docs/project-constitution.md`, spec template and `.spec` are absent in
this checkout and relevant adjacent project locations. This file is the ticket-grounded spec.
Adder schema pinned to v0.47.0 (`event/governance.go`, `docs/governance.md`), not moving main.
Do not change live ingestion or assert epoch transitions from transaction events.

## Implementation and commands

New files only in `queue-backend/src/adder-shadow` and the opt-in CLI. No existing
writer or live entities changed. `readGovernance` uses one repeatable-read snapshot;
summary reads refuse any checkpoint mismatch or historical slot. Relationship queries
look up the delegated DRep's latest votes laterally by credential hash, so the identity
decoder runs only on that DRep's votes; directory delegator counts are grouped once.
Prior-action lineage uses recursive CTEs with missing/cycle/depth flags.

ClickHouse 26.11.9.22 uses typed immutable facts (dimensions plus exact text payloads)
for **all five** governance families, and a manifest published after the complete rebuild.
Readers pin that manifest. Historical votes are reduced to each voter's latest vote per
action at the requested slot. A rollback is corrected by rebuilding from the canonical
shadow; no incremental columnar-ingestion throughput is claimed. Incomplete generations
are unreachable. Retained generations consume space; drop the **owned disposable**
database on teardown. `compare` and `benchmark` recreate that database first, so its
storage figure covers exactly one generation, and both refuse any slot other than the tip. Rebuild holds a full snapshot in client memory: this small lab tool
is not an unbounded production backfill implementation.

```sh
export ADDER_READ_DATABASE_URL="$ISOLATED_POSTGRES_URL"
export ADDER_READ_CLICKHOUSE_URL="$ISOLATED_CLICKHOUSE_URL"
export ADDER_READ_SCHEMA=adder_read_lab100
# Local PostgreSQL 17 only; fresh isolated schema, never an application DB/schema.
# ClickHouse: pin 26.11.9.22, loopback HTTP 28158/TCP 29158, 1 GiB server memory,
# max_thread_pool_size=256, background_pool_size=16, background_schedule_pool_size=4.
# Each query has max_threads=2 and max_memory_usage=512 MiB. No CPU quota was enforced.
pnpm --dir queue-backend exec ts-node scripts/governance-read-experiment.ts seed 100
pnpm --dir queue-backend exec ts-node scripts/governance-read-experiment.ts relationships
pnpm --dir queue-backend exec ts-node scripts/governance-read-experiment.ts compare
pnpm --dir queue-backend exec ts-node scripts/governance-read-experiment.ts benchmark 50
# Repeat seed/benchmark on fresh adder_read_lab1000, with seed 1000.
# For a copied #557 shadow: use its adder_read_ schema, do not seed, and record independent
# chain range/provider evidence before calling its contents representative Preview data.
```

The `seed` command refuses existing schemas. Both endpoints must be loopback. Read initialization adds
indexes/materialized views only to the explicit isolated shadow schema; schema names are
validated, query values parameterized. The CLI never imports the application modules.

## Observed lab results, 2026-12-04 (re-run after review fixes)

Raw samples, plans, seed timing, failure status and error are checked in under
[`experiments/governance-read/evidence`](../../experiments/governance-read/evidence).
Dataset is **synthetic**, deterministic SHA-256 labels, no real Preview transactions.
Each identity has two proposals, votes from DRep/SPO/committee with changes, DRep
registration/update/retirement, key→script redelegation and committee changes. Deposits
include `18446744073709551615`. Same canonical synthetic tip: block 102, slot 300,
hash `0ab3b559baf4fd1056b9250ed1f66639fd5d4cdd99264df3391b4961cf19bcaf`.

100 identities: 200 proposals, 1,200 historical votes, 400 DRep certificates, 200 delegation
certificates, 200 committee certificates. Five untimed bundles then **4 readers × 50**
bundles per candidate. Each bundle is directory (first 50, empty search), proposal vote
counts and one credential's history, with snapshot/generation checks included. This is
end-to-end client latency, not isolated SQL latency; PG plans include server execution
times and buffers. Candidates run sequentially on a shared sandbox, not controlled hardware.
PostgreSQL 17.12, ClickHouse 26.11.9.22, Node 24.22.1. No cold-cache claim. These figures
replace the first run (Node 26.13.1), which predates the review query fixes.

| Candidate | p50 ms | p95 ms | p99 ms | bundles/s |
| --- | ---: | ---: | ---: | ---: |
| Indexed shadow PostgreSQL | 72.95 | 103.60 | 134.68 | 51.03 |
| Shadow PostgreSQL materialized latest-state summaries | 8.33 | 10.25 | 25.65 | 442.56 |
| Isolated immutable ClickHouse facts | 59.59 | 82.92 | 93.24 | 64.57 |

100-identity seed: 1,325 ms; summary refresh: 90 ms; columnar snapshot build: 368 ms.
On the same seed, the review fixes returned identical relationship and directory rows
(100 credentials at slots 200 and 300, 0 mismatches) and cut single-query execution from
63 ms to 0.6 ms (relationship) and 17 ms to 1.2 ms (directory).
These are single observations, not percentiles or production build-time budgets. All three
answer sets match before timing and are rechecked afterwards. The harness stops on any
mismatch; failures never produce a successful measurement report.

At **1,000 identities (10×)**: seed took 8,392 ms; ClickHouse failed with
`MEMORY_LIMIT_EXCEEDED` against its **1 GiB** server budget, as did the earlier runs on the
unfixed queries. The idle server already held 651 MiB resident before the run, so most of
the budget is server baseline rather than this workload. No
latency/throughput result is published for that size. The limit was not raised. This is a
failure of this configuration/workload, not proof ClickHouse generally cannot handle it.

## Incomplete acceptance / blockers — no recommendation

1. #556 !840 is merged into `dev`, but its description explicitly reports no live deployment,
   governance observation, capacity/restart/history acceptance. #557's public-relay recovery
   is useful prior evidence, **not** a substitute for #556's stream. No remote infrastructure
   was changed or inspected using another person's identity.
2. No independently verified representative Preview governance range was supplied or
   captured in this run. No shadow counts/registrations/votes were compared with an
   independent provider. Fixture chain points are synthetic, not chain acceptance.
3. Approved latency/freshness/resource/cost targets are absent. Proposed lab limits were
   written before measurement; they are not stakeholder agreement. Full comparison stays
   incomplete, and neither PostgreSQL nor ClickHouse is recommended from these timings.
4. Current app baseline requires an isolated, provenance-recorded app snapshot. The service
   reads all `proposal_votes` and `drep_delegators` and deduplicates aliases in memory; the
   repository also has SQL aggregates. This run measures the new shadow model, **not** that
   current-app baseline; they must not be relabelled as equivalent.
5. Adder v0.47 governance events omit live stake amounts, historical epoch voting power,
   eligible-power denominators, epoch-driven lifecycle, off-chain names/descriptions and
   stake credential kind. Therefore proposal **stake**, turnout, voting-power trends, real
   name search and stake-address traversal are unsupported here. Zero delegators means zero
   observed certificates, not complete ledger coverage; retirement is observed certificate
   state, not inferred epoch inactivity. Stake hash collisions cannot be disambiguated.
6. Cold server/OS cache runs, concurrent ingestion/read freshness, transactional DB impact,
   database CPU/RSS/disk-I/O time series, ingestion lag, operational pricing and representative
   growth remain unmeasured. Client resource usage and store bytes in JSON are not substitutes.
   PostgreSQL summary plans and per-query client percentiles are not collected; current raw
   PG plans cover indexed queries/relationships only. The 10× candidate failed its memory budget.
7. Genuine cross-database incremental catch-up, in-flight outage/rollback cost, live committee
   credential provenance and retirement coverage need the real stream and independent oracle.
   Tests demonstrate full-generation rebuild/correction, not those live acceptance claims.

No feature-specific manual pipeline job is required. Existing `app-preview`, `production`
and optional `weblate_screenshots` are untouched and must not deploy this local experiment.
Keep the MR Draft and the issue unchanged until evidence gates are met. Do not auto-close.


### Review correction: real DRep identifiers

Pinned Adder emits legacy hash-only DRep IDs on certificates/delegations, while pinned
gouroboros `Voter.String()` emits tagged voter IDs (key header `22`, script header `33`;
standard script header `23` is also recognized). Equality of raw ID strings is **not** a
valid join. The first matching-string fixtures were replaced with valid bech32 legacy/tagged
IDs; they exposed a lost relationship and double-counted vote aliases before the fix.

The read layer now checksum-decodes the identifier, verifies its embedded 28-byte hash
against the preserved source hash, and joins `credential kind:hash`. Unknown/bad identifiers
never create a DRep edge. Both SQL (immutable isolated function and expression index) and
columnar projection use the same validated semantics, checked on 120 seeded variants and
wrong-hash vectors. Source IDs remain untouched. Recreate this disposable experiment schema
when changing read-model versions; this is not a production migration path.
