# Historical pool voting stake (#442)

Source of requirements: GitLab #442, #320 and #441, read 2026-11-29.
Target: release/2.0.0. Backend/indexer only; no deployment or direct node/db-sync.
The referenced `.claude/docs/project-constitution.md` and spec directory are absent.
This spec records the ticket contract rather than inventing a replacement policy.

## Contract and slices

- R1: one pool/epoch row, bigint lovelace and historical default: `none`,
  `abstain`, `no_confidence`; SQL NULL means **unknown**, not none.
- R2: shared DRep/SPO epoch header and member schema; a distribution is readable
  only when complete, exact-epoch, unique, fully validated and its count matches
  the authoritative expected member count. Never promote the rolling DRep cache.
- R3: guarded native Koios history reader, stable ordering, exact total pagination,
  bounded backfill and atomic idempotent epoch replacement. Failed/short reads
  never publish a completion marker. Store source provenance with each epoch.
  A pool-history failure is logged and retried later; it never fails, defers or
  rolls back the existing DRep stake batch.
- R4: one cached batch distribution reader for both stake bodies, reused by the
  tally loader per distinct evaluation epoch. Missing/incomplete means null.
- R5: preserve calculator non-voter/default/bootstrap/hard-fork/security rules.
- R6: document source limitations and comparison evidence; remain Draft until
  historical defaults, identifier evidence, semantics sign-off and three-action
  comparisons on each network are verified.

Slices: schema/contracts; worker and source; batch loader and integration tests.

## Source decision and unresolved requirements

Koios v1.4.2 documents `/pool_voting_power_history` on Preview and mainnet,
with only pool ID, epoch and amount. Preview epoch 1000 was read successfully.
`pool_info.reward_addr_delegated_drep` is explicitly **current**. Account update
history includes transaction hashes but not delegation targets; reconstructing
reward-account changes and certificates needs verified ordering/epoch semantics.
Do not invent those semantics or use today's default. The supplied adapter stores
unknown defaults and never marks those snapshots complete. This blocks live pool
percentages, rather than enabling a plausible incomplete figure.

`KOIOS_POOL_HISTORY_URL` has no default; an operator must configure a same-network
native Koios endpoint with indexing capacity (not the Blockfrost-shaped gateway).
`GOVERNANCE_STAKE_TALLIES_ENABLED=true` is an explicit activation gate, default off,
only after source/default/semantics review. No environment is changed by this MR.
A body/epoch complete snapshot is a ledger distribution, not the set of voters.

## Tests

Validate bigint bounds, unknown versus none defaults, duplicate IDs, wrong epoch,
short/failed/count-changing pages, disabled configuration, idempotent replacement,
rollback, and count completeness. Verify bounded batch/cached reads, current versus
closing epoch selection, percentage/default rules, and missing-data nulls.
Manual acceptance: three closed pool-voted actions on Preview and three on mainnet
must match GovTool/AdaStat Yes to one decimal. Not satisfied by calculator fixtures.
