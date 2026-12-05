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

## Direct gateway reads (5 December 2026)

Direction: read governance data from the internal gateway at request time
instead of syncing it into the application database. Infrastructure
[!452](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/merge_requests/452)
serves `GET /api/v2/governance/committee?epoch=` from our db-sync: members with
CIP-129 cold and hot IDs, term expiry, resignation, quorum and no confidence per
epoch. That is the authoritative history R6 waited for, so the tally reads it
directly and the snapshot job stays unused.

- **Switch.** `COMMITTEE_GATEWAY=true` on the backend, with the existing
  `COMMITTEE_SNAPSHOT_NETWORK` read gate and the gateway pair (`CARDANO_API_URL`,
  `CARDANO_API_PROJECT_ID`). Off: the stored tables are read as before.
- **Read.** `loadGovernanceTallies` asks `loadGatewayCommittees`
  (`backend/src/governance/committee-gateway.ts`) for each evaluation epoch. It
  first checks the gateway tip's `network` (cached 10 minutes) and reads nothing
  from a gateway on another network. The same flag moves the other two committee
  readers, so no page mixes sources: the action's vote list (non-voting members,
  `ProposalVotesService`) and the voting-bodies analytics committee series,
  whose coverage is the first and last epoch the gateway answered.
- **Aliases.** A member's aliases are its hot keys at the end of every epoch in
  which a committee vote on the loaded actions was cast (never after the
  evaluation epoch), each in CIP-129, CIP-5 (`cc_hot1` / `cc_hot_script1`) and
  hex spelling. A rotated key keeps resolving to its cold member; a shared
  identifier fails validation and leaves that epoch's committee unavailable, and
  so does an unanswered vote epoch, whose missing aliases would otherwise leave
  a rotated-key vote silently unresolved.
- **Cache.** Closed epochs never change and stay cached in the process (512
  epochs); the tip epoch is re-read after a minute. A failed read (tip or epoch)
  is logged and retried after 15 seconds, so an outage costs one timeout per
  window rather than one per request.
- **Failure.** An epoch the gateway cannot answer leaves the three committee
  inputs unavailable for that tally, exactly like missing stored state. It never
  fails the request.

**Known gap.** Hot keys are as of each epoch's end: a key authorised, used and
replaced within one epoch leaves that vote unresolved. None on Preview today.

**Preview check (5 Dec, tip 1502).** All 1,592 actions, 17 with committee votes:
41/41 committee votes resolve to a member at their action's evaluation epoch.
First request per action 32 ms at most (2 gateway reads), cached afterwards 1 ms.
A batch over all 300 distinct evaluation epochs from a cold cache took 1.35 s.

**Activation (Preview).** Set `COMMITTEE_GATEWAY=true` and
`COMMITTEE_SNAPSHOT_NETWORK=preview` in the backend env file and roll the API.
Roll back by unsetting `COMMITTEE_GATEWAY`. Mainnet is out of scope for now.
Once Preview is accepted, the snapshot job and the `committee_epoch_*` tables can
be removed in a follow-up.
