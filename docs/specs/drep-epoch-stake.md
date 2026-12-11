# Complete DRep epoch distributions (#441)

Target release/2.0.0. Ticket #441, #320 implementation note, specs 03 and 07,
README/CONTRIBUTING/AGENTS/CLAUDE apply. Referenced .claude constitution/specs
and external .spec documents are absent in the bounded fresh checkout/parent.

## Requirements and locked contract

- R1: retain every registered DRep, including zero stake and explicit historical
  activity, and both automatic options. Bigint lovelace, no rolling-cache reuse.
- R2: trusted internal `drep-stake-epoch` job carries `DRepEpochSnapshot`: network,
  epoch, complete=true, source, expectedMembers, expectedTotalLovelace and members
  (voter, amountLovelace, active). Count and total are authoritative independent
  control totals, not totals invented from a partial page. Every member is required.
- R3: validate whole sets before writing; normalize CIP-105/129 IDs, reject duplicate
  aliases and unknown activity, require active automatic options. One atomic write
  stores rows, marker and DRep provenance. Concurrent replay is idempotent and a
  complete epoch is immutable. Legacy markers without provenance are not accepted.
- R4: shared exact-epoch batch/cache feeds the existing tally. Missing, corrupt,
  wrong-network, incomplete or unsigned-off mainnet evidence yields null. Existing
  calculator rules exclude inactive/abstain; automatic No Confidence is Yes only
  on that action type; non-voters count No. Closing/current lookup is unchanged.
- R5: backfill starts at earliest stored evaluation epoch on each deployment;
  bounded missing-epoch selection supports a future verified producer. No guessed
  activity, current-state fallback, new node/db-sync connection or public import API.
- R6: document source and rollout blockers; six explorer comparisons and actual
  both-network backfill remain mandatory acceptance gates, not fixture tests.

## Source audit and decisions

Koios artifacts c202fce5c499b117538f1886c7a9a207cfe2707b expose
`drep_voting_power_history` and `drep_epoch_summary` on both networks. History is
ID/epoch/amount only. Its `_epoch_no` filter references the left-joined drep_distr
row, so registered zero-power DReps without one are omitted. Summary counts/sums
that same table and cannot prove inclusion of every registered DRep or activity.
`drep_info.active` is current, not historical. Do not combine it with old stake.
No Koios indexing producer is added without an approved complete historical source.
Blockfrost's current OpenAPI lists DRep info, delegators, metadata, updates and
votes, not a complete epoch-keyed stake/activity set. Deployed gateway extensions
were not inspected; an additional authoritative endpoint remains possible.
An internal job is an ingestion boundary, not source authentication or a backfill.
Only trusted Redis producers may submit it; no schedule or public route is added.

`DREP_SNAPSHOT_NETWORK` must be preview or mainnet on writer and reader and match
that database's chain. `GOVERNANCE_STAKE_TALLIES_ENABLED=true` also enables reads.
Mainnet additionally requires `DREP_EPOCH_SEMANTICS=closing_epoch` only after human
sign-off. Neither variable nor deployment is changed here. Cache keys include the
configured network/semantics so a changed gate cannot reuse another network.

Slices: locked contract; strict snapshot validation/atomic persistence; cached
reader and tally regressions; PostgreSQL tests and source/rollout documentation.
