# Dingo/Adder API coverage — Preview test 4

## Verdict and evidence boundary

**Incomplete / no provider cutover.** There is no accepted #556 Preview Dingo
API endpoint, so every Dingo field below is **unverified**, not unsupported and
not verified. Local synthetic contract tests are not recordings from Dingo.
The current gateway/legacy routing remains unchanged; do not infer production
readiness from this experiment. No transaction, deployment or external message
was sent for these checks.

Candidate versions from #556: Dingo **0.94.2** (`ea9a4b2`), Adder **0.47.0**
(`3e43658`); actual running version, image digest, storage mode, bootstrap point,
retained history and API configuration are **unverified**. The
[#556 deployment MR](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/840)
is merged deployment preparation, not accepted live service evidence (live GitLab
read on 4 December 2026). The run's handoff says NtC
socket integration, which is not an application Blockfrost REST endpoint.

Source evidence read: [Dingo pinned README](https://github.com/blinklabs-io/dingo/blob/v0.94.2/README.md)
(testnet-only/pre-production warning; API and core indexing differ),
[Adder pinned governance schema](https://github.com/blinklabs-io/adder/blob/v0.47.0/docs/governance.md)
(transaction-positioned certificates/proposals/votes, not a balance snapshot),
[existing gateway contract](../cardano-api.md),
[complete DRep snapshots](../specs/drep-epoch-stake.md) and
[delivery/recovery investigation](../specs/557-adder-delivery-recovery.md).
#557's separate public-relay evidence does not establish #556 API coverage.

## Provider request inventory

Paths relative to `/api/v0`. GET unless stated. All queue methods below have
synthetic fixtures in `requests.ts` and exact request/response tests in
`requests.spec.ts`, which also fails if a new `get*` provider wrapper is added to
`BlockfrostService` without a fixture; fixture IDs are deliberately synthetic, not known actions.
No test enumerates live data or consumes real credentials.

| Method | Path | Semantics / principal consumers |
| --- | --- | --- |
| getLatestBlock | `/blocks/latest` | Live tip/epoch freshness; stake preflight and chain context |
| getLatestEpoch | `/epochs/latest` | Current epoch; workers, backend metrics and voter services |
| getEpoch | `/epochs/{epoch}` | Exact historical epoch; backend/queue block-time context |
| getBlock | `/blocks/{hash}` | Historical position/time; activity and vote backfill |
| getEpochParameters | `/epochs/latest/parameters` | Queue current protocol params; backend accepts `/epochs/{epoch}/parameters` for exact-epoch tallies too |
| getStakeAddressInfo | `/accounts/{stake}` | Current controlled amount/delegation; stake worker; backend voter, note/upload access, DRep services |
| getAddressesRelatedToStakeAddress | `/accounts/{stake}/addresses` | Backend miscellaneous/voter wallet-address lookup; queue wrapper exists |
| getAddressUtxos | `/addresses/{address}/utxos` | Backend miscellaneous UTxO builder; queue wrapper exists |
| submitTransaction | **POST** `/tx/submit` | Backend transaction flow; binary CBOR, once only; queue wrapper exists |
| getAllDReps | `/governance/dreps` | Unpaged wrapper; active worker uses paged variant |
| getAllDRepsWithPagination | `/governance/dreps?page={p}&count={n}&order={o}` | Governance/stake inventory |
| getDRepInfo | `/governance/dreps/{id}` | Stake/governance workers: power and current status |
| getDRepMetadata | `/governance/dreps/{id}/metadata` | Governance metadata/anchor sync |
| getDRepDelegators | `/governance/dreps/{id}/delegators?page={p}&count={n}&order={o}` | Delegator membership/current amount |
| getDRepVotes | `/governance/dreps/{id}/votes?page={p}&count={n}&order={o}` | DRep vote sync |
| getAllProposals | `/governance/proposals?page={p}&count={n}&order={o}` | Proposal inventory |
| getProposal | `/governance/proposals/{tx}/{index}` | Proposal details and lifecycle |
| getProposalWithdrawals | `/governance/proposals/{tx}/{index}/withdrawals?page={p}&count=100&order=asc` | Exact withdrawal sum |
| getProposalMetadata | `/governance/proposals/{tx}/{index}/metadata` | Anchor and human-readable metadata |
| getProposalVotes | `/governance/proposals/{tx}/{index}/votes?page={p}&count={n}&order={o}` | Proposal vote sync |
| getPoolMetadata | `/pools/{id}/metadata` | Pool stake sync; 404 maps to null |
| getTransaction | `/txs/{hash}` | Block/time/slot resolution |
| getTransactionCbor | `/txs/{hash}/cbor` | Wrapper available, no current production caller found |

`assertGovernanceSourceFresh` composes live epoch and block probes; it is not
another endpoint. `getIpfsContent` uses a separate IPFS gateway and no Cardano
project credential. It is not a Dingo query. Backend additional wrappers overlap
the queue methods, except its optional historical epoch parameters argument.

**Pagination limitations:** DRep/proposal/delegator/vote workers explicitly page.
UTxO/account-address wrappers currently make a single request without page/count;
verify multi-page addresses before considering replacement. Do not silently call
page one a complete wallet. Preserve empty array termination, order, count and
repeated/missing-page detection in live evidence. The current methods are not
changed by this MR.

**Errors:** preserve authoritative 404, 403 authentication, 402 quota, 429 throttle,
transient 5xx/transport deferral and sanitized responses. 401/403/429 or a
not-synced node do not prove an endpoint unsupported. Queue list/amount validation
exists but is not a full response schema validator; these fixtures test client
pass-through, not server compliance. Never certify Dingo from a mocked response.
POST transport/5xx has `SUBMISSION_OUTCOME_UNKNOWN`; reconcile the transaction
hash before any resubmission. Existing gateway mode does not fail over.

## Field-level coverage ledger

For **each named field** in every row: Dingo 0.94.2 candidate status =
**unverified**; live evidence = **none (#556 API unavailable)**. Keep the existing
source listed. Unsupported requires pinned implementation evidence or an
authoritative statement, not an empty response. Verified requires sanitized
request/response artifacts and same-point independent evidence. These grouped
rows enumerate the contract fields; unknown additional provider fields are not
implicitly certified.

| Data / fields (each unverified) | Existing source | Required evidence |
| --- | --- | --- |
| DRep `drep_id`, `hex`, `amount`, `active`, `active_epoch`, `has_script`, `retired`, `expired`, `last_active_epoch` | Gateway DRep detail | Complete independent registry, total and members; authoritative live/snapshot epoch semantics |
| Delegator `address`, `amount`; account `stake_address`, `active`, `controlled_amount`, `drep_id` | DRep delegator pages + account detail | Named account sample, exact same-point balances and delegation; don't equate controlled amount with historical voting power |
| Historical snapshot `epochNo`, `amountLovelace`, `active`, complete membership | Trusted internal DRep epoch snapshot producer boundary | Authoritative epoch distribution/activity query and history; internal import contract is not an upstream provider |
| Proposal `id`, `tx_hash`, `cert_index`, `governance_type`, `governance_description`, `deposit`, `return_address` | Gateway proposal detail | Known Preview action identity/body/deposit and independently resolved submission epoch |
| Proposal `ratified_epoch`, `enacted_epoch`, `dropped_epoch`, `expired_epoch`, `expiration` | Gateway proposal detail | Known actions in available lifecycle states, including null-versus-absent distinction; predicted expiration is not observed expiry |
| Withdrawal `stake_address`, `amount` | Gateway paged withdrawals | Complete pages and exact integer total; do not sum incomplete pages |
| Metadata `url`, `hash`, `json_metadata` | Gateway metadata + separate IPFS fetch | Independently checked anchor bytes/hash; anchor presence is not validated off-chain content |
| Vote `tx_hash`, `cert_index`, `voter_role`, `voter`, `vote` | Gateway proposal/DRep vote pages | Known voter/action/choice, current canonical chain and pagination |
| Latest epoch `epoch`, `start_time`, `end_time`; latest block `hash`, `epoch`, `slot`, `time` | Gateway live probes | Independent tip, epoch interval and epoch-boundary capture |
| Parameters `epoch`, `min_fee_a`, `min_fee_b`, governance threshold fields | Gateway current / backend epoch-keyed params | Full exact-epoch response, every threshold consumed by tally; historical support separately established |
| UTxO `address`, `tx_hash`, `output_index`, `amount[].unit`, `amount[].quantity`, `block`, `data_hash`, `inline_datum`, `reference_script_hash` | Gateway UTxOs | Complete multi-asset pages and independent same-tip UTxO set; preserve datum and script references |
| Account addresses `address` | Gateway account addresses | Full multi-page address set for the chosen account |
| Transaction `hash`, `block`, `block_height`, `block_time`, `slot`; CBOR `cbor` | Gateway transaction/block routes | Known immutable transaction and canonical block context |
| Pool metadata `name`, `ticker` | Gateway pool metadata | Valid/missing anchor cases; no inferred pool voting power |
| Submission response transaction hash; HTTP errors | Gateway POST | Offline binary/authentication/no-retry checks only in this run. No live submission compatibility claimed |

The parameters coverage includes each consumed threshold: `dvt_motion_no_confidence`,
`pvt_motion_no_confidence`, `dvt_update_to_constitution`,
`dvt_hard_fork_initiation`, `pvt_hard_fork_initiation`,
`dvt_treasury_withdrawal`, `dvt_committee_normal`,
`dvt_committee_no_confidence`, `pvt_committee_normal`,
`pvt_committee_no_confidence`, `dvt_p_p_network_group`,
`dvt_p_p_economic_group`, `dvt_p_p_technical_group`, `dvt_p_p_gov_group`,
and `pvtpp_security_group`. All are unverified individually; committee quorum
comes from the separate epoch committee state, not an inferred threshold.
Full parameters/UTxO payloads used by wallet tooling also remain unverified,
including any provider extension not enumerated above.

Potential analytical consumers also need complete historical automatic Abstain and
No Confidence entries and activity at the evaluation epoch (see epoch-stake spec).
Adder certificates alone do not provide those distributions or account rewards.
The current stake worker converts DRep detail to `Number` for the rolling ADA
cache, while storing snapshot input as a string; that existing rolling cache is
not an independent exact-precision reference. This MR neither changes nor endorses
that conversion. Parity uses raw decimal strings and `BigInt` only.

## Equivalent analytical quantities

Every candidate (current PostgreSQL, optimized PostgreSQL, optional columnar)
must use the same observation envelope: Preview magic 2, block hash/slot,
evaluation epoch, live/snapshot flag, source/release/query, capture timestamp,
completeness/control totals and rollback generation. Preserve raw provenance next
to the normalized result. Never compare two different tips just because their
epoch number matches. A hash/slot match is required; a rollback invalidates that
observation until its block is canonical again.

| Metric | Definition / epoch semantics | Freshness and provenance |
| --- | --- | --- |
| DRep voting power total/distribution | Exact sum of a complete registry, including explicit zero-power DReps/automatic options, at the agreed ledger snapshot epoch, with historical activity | Query/epoch semantics must be confirmed by Blink Labs; complete control totals required. Never use current active flags for old epochs |
| Delegator controlled balance sample | Exact `controlled_amount` per named stake key at the agreed chain point; **live**, not epoch voting weight | Independently record account/reward components, sample membership and source tip; no claim that sample is population total |
| Historical DRep snapshot | Distribution AND activity at the exact evaluation epoch | Trusted complete snapshot evidence, not the timestamp when a rolling cache happened to sync |
| Proposal lifecycle counts | Count actions by observed submission/ratification/enactment/drop/expiry at the canonical point and evaluation epoch | Keep nulls and lifecycle event provenance; do not infer enactment from a vote/certificate or expiration date alone |
| Votes/delegations | Canonical latest effective state plus separately retained historical events at the chosen point | Atomic projection checkpoint and rollback generation from #557; no duplicate counts on replay |
| Metadata coverage | Count separately: anchor present, bytes retrieved, hash verified, parsed metadata usable | Record fetch time and content hash independently of chain capture; mutable HTTP success is not anchor verification |
| UTxO/address completeness | Exact wallet/address set at the canonical point | Full pages, asset quantities, datum/script refs; do not combine pages across tips |

Freshness budgets are explicit inputs to the offline comparator, not invented
production SLAs. For immutable historical snapshots, use the capture-time clock
when reproducing an old result and label it historical, never fresh-at-now.
#558 comparison targets remain a separate approval/evidence dependency.

## Offline reproduction

Node 26 and pinned pnpm 12.21.0; install backend and queue dependencies from
lockfiles (queue's tests import backend migrations). From `queue-backend`:

```sh
pnpm test src/experiments/dingo-coverage --maxWorkers=6
pnpm typecheck
pnpm build
node dist/src/experiments/dingo-coverage/check-evidence.js candidate.json reference.json 2026-12-04T08:30:00Z 60000
```

The CLI reads files only; **no HTTP client or provider credentials**. Exit 0 means
equality of supplied stake observations, not live API acceptance. Exit 1 and
`unverified` means mismatch, stale/partial/malformed data or bad files/arguments.
Use `StakeObservation` in the [locked contract](../../queue-backend/src/experiments/dingo-coverage/contract.ts).
`capturedAt` and the `now` argument must carry `Z` or an explicit offset; a
zone-less time is rejected so the freshness verdict never depends on the host
timezone. `check-evidence.spec.ts` covers the command's exit codes.
`complete=true` is an operator attestation, not automatic proof: record the
independent registry/control total and canonical DRep ID normalization (including
CIP-105/CIP-129 aliases). Do not combine aliases or count both as distinct voters.
Both sources must use exactly the same canonical identities and sample.

## Deferred live acceptance (R3/R4)

1. Obtain #556 acceptance: pinned running digest/release, Preview magic 2, API
   indexing/storage mode, tip and retained-history observations. Confirm whether
   REST must be separately enabled; an NtC socket is not a REST adapter.
2. From an approved isolated client, **GET only** the inventory. Use separate
   credentials for each source and never copy project IDs into evidence. Record
   request path/query/status, timestamp, release, storage mode and raw response
   artifact checksums. Sanitize auth/cookies/URLs before committing evidence.
3. Choose a known Preview action and DRep/delegator sample from an independent
   source, not invented fixture IDs. Capture complete DRep registry/control totals
   and sample balances at one canonical block/epoch. If either API cannot pin to
   that point, mark parity unverified rather than copying the current tip label.
4. Capture independent pairs immediately before and after an epoch transition.
   Compare each pair separately with the CLI; never compare pre-boundary Dingo
   with post-boundary reference. Establish snapshot lag/history and zero-stake
   registration/activity explicitly. Retain raw requests and approved semantics.
5. Independently validate action lifecycle fields and anchor bytes/hash, paged
   votes/delegators/UTxOs/accounts, empty pages and safe error cases. HTTP 200 does
   not prove semantic parity. Do not POST a transaction to test this ticket.
6. Update each field to verified/unsupported/unverified with version and artifact
   links. Keep existing sources for every remaining gap. #559 stays incomplete
   until live acceptance and authoritative semantics are recorded.

## Blink Labs questions — draft only

A Lido Nation human must review and send this; no external message was sent.

```draft
We are testing Preview with Dingo 0.94.2 (ea9a4b2) and Adder 0.47.0
(3e43658), preserving our existing providers until parity is established.
Which supported query, exact request and storage/API mode returns:
(1) complete DRep voting-power distribution, including registered zero-power
DReps, automatic options and historical active/expired/retired status;
(2) delegator controlled balance and reward components, separately from
epoch voting weight; and (3) observed proposal ratified/enacted/dropped/expired
epochs, rather than only proposal submission and predicted expiration?

For each, what ledger snapshot/evaluation epoch does it represent; when does
it change across the boundary; can we pin a block hash/slot and query older
epochs; what bootstrap/backfill/history retention is necessary? Please give
authoritative examples and precision/ID/pagination/error semantics. Which
Blockfrost-compatible routes in our inventory are implemented in this release,
which are unsupported, and which require separate indexing/plugins? How do
metadata anchor retrieval/hash validation and read-only submission validation
work? We will not submit a real transaction merely to test compatibility.
```
