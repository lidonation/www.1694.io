# Committee epoch state (#440)

Target: release/2.0.0. Started 2026-11-29T18:00:16Z.

## Requirements

- R1: Store a network/epoch header and one row per cold credential, including current hot credential, known earlier vote identifiers, term expiry and resignation. Threshold is a rational number; confidence is normal/no_confidence. Explicit completeness and member count gate every read.
- R2: An internal snapshot ingestion job validates the complete envelope before any write. Replace an epoch atomically and serialize concurrent replays; a short, duplicate or invalid snapshot cannot replace complete data. No public ingestion route.
- R3: Read exactly the evaluation epoch in the loader's second batch, without per-action queries. Incomplete, wrong-network and malformed sets yield all three committee inputs null.
- R4: Eligible means term expiry >= evaluation epoch, hot key present, not resigned. Earlier hot keys map to the same cold member; latest chain-ordered vote wins once without changing cast counts.
- R5: Stored confidence selects the existing committee-update thresholds. No change to DRep/pool distributions or UI.
- R6: Production ingestion/backfill starts at the earliest stored action evaluation epoch on each network, only from an authoritative historical source. Never manufacture history from current state.
- R7: Mainnet exposure requires human epoch-semantics sign-off and three closed-action comparisons per network against GovTool/AdaStat.
- R8: Update the canonical #320 implementation note with source evidence, verification and remaining blockers.

## Locked integration contract

`CommitteeEpochSnapshot` is an internal queue payload (not a public API): network,
epochNo, source, complete, expectedMemberCount, confidence, threshold numerator /
denominator, and members (coldCredential, hotCredential, voterAliases,
expirationEpoch, resigned). Aliases are exact identifiers as stored in
proposal_votes, not inferred from a name or from voting participation. A complete
snapshot must supply the entire alias history needed to resolve prior votes.

Two tables: committee_epoch_states (network + epoch primary key) and
committee_epoch_members (network + epoch + cold credential primary key and header
foreign key). Completeness is published only with all members in one transaction.
The same database stores one network today, but keys still include network to
prevent accidental cross-network ingestion/read.

`COMMITTEE_SNAPSHOT_NETWORK=preview|mainnet` enables reads and accepts internal
jobs only for that network; unset disables both. Mainnet reads additionally need
`COMMITTEE_EPOCH_SEMANTICS=closing_epoch` after human approval. Lookup keeps the
existing closing/current epoch rule. No signed-off deployment configuration is
added here.

## Source decision and blocked acceptance

Verified 29 November 2026 against Koios mainnet/preview OpenAPI and SQL:
`committee_info()` is current-only (no epoch argument, latest enacted committee
and latest hot key). `committee_votes` contains votes, not membership history.
Blockfrost OpenAPI `/governance/committee` likewise describes current state.
Public Koios limits documented: 100 calls / 10 seconds per IP, 1000 rows/page,
429 cooldown 60 seconds, 30-second timeout. No historical adapter is safe from
these contracts. No new direct node/db-sync connection is authorized.

R6 and R7 remain blocked: no producer, recurring schedule, live backfill or live
figures are claimed. The job is the tested persistence boundary for a future
approved historical producer, not evidence of a working history provider.
Real proposal_votes identifier encoding and hot-key lineage still need comparison
against the eventual source. Do not enable reads until that is verified.

## Tests

Unit: rejected snapshots, eligibility boundaries, alias collisions/rotation,
confidence, missing/partial data, network and mainnet gating.
PostgreSQL: migration up/down, atomic replay/rollback and bounded two-query loader
for multiple actions/epochs. Existing consumer parity suites remain required.
