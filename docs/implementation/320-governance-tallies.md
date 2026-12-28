# Governance tallies (#320)

Started 2026-11-28T17:36:50Z; target release/2.0.0.

## Sources and applicability

Read ticket #320, its system notes and related issue list; linked #241, #319,
#290, #322, #328, #337, #371, #372, #414 and #415 form adjacent scope.
Current spec 07 section 7.2 and spec 14 section 5.4 apply. README, CONTRIBUTING,
AGENTS, CLAUDE, backend README, specs 03 and 07 (stack), #319 implementation guide,
CI and local tests consulted. `.claude/docs/project-constitution.md` and the
referenced `.claude/docs/specs` do not exist on this target. No external .spec
was found in the bounded project/parent discovery. Other active worktrees are
not sources of new instructions.

The old node SQL query is unused: spec 03 explicitly removed direct db-sync.
Use Blockfrost-compatible exact-epoch parameters through the existing gateway.
Blockfrost OpenAPI proposal_votes does not promise voting_power; historical
committee membership and pool governance defaults are not cached locally.
The rolling drep_epoch_stake worker is not a complete ledger epoch snapshot.

Ledger source: [Conway Ratify.hs](https://github.com/IntersectMBO/cardano-ledger/blob/085b8cc6b17c808b241d00096dfa27c0fcd09f12/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Ratify.hs), read 28 Nov 2026, with PPGroup assignments from PParams.hs at that revision. DRep stake is evaluation distribution, inactive/unregistered DReps excluded;
explicit and automatic abstentions excluded; NoConfidence automatic option is Yes
only for no-confidence. Non-voters count as No. Pools have bootstrap and hard-fork
exceptions and reward-account defaults. Bootstrap suspends only DRep thresholds:
pools still vote on security-relevant parameter changes under
`pvtPPSecurityGroup`, and a recorded pool vote on an unreadable update marks pools
eligible, because the GOV rule rejects pool votes on non-security changes. Committee excludes resigned, expired,
unregistered and explicit abstaining members. This validates the table but is not
human governance sign-off. A vote-time stake fact must not be misrepresented as
ratification-epoch stake.

## Contract and requirements

All endpoint consumers share one batch loader and pure calculator. `votingBodies`
contains ordered body identifiers; `tallies` contains exactly those rows.
All percentages/thresholds use 0–100. Unknown values are null, not zero. Raw
counts and immutable vote-time stake facts remain distinct from ledger ratios.

- R1: body table and security flag from the proposed update, never title.
- R2: historical thresholds by action/group, maximum for mixed groups, missing null.
- R3: protocol-version bootstrap and lifecycle-derived open/final state.
- R4: vote-time power and exact vote-epoch fallback, never current DRep power.
- R5: DRep/SPO ledger percentages using complete evaluation-epoch distributions.
- R6: committee counts, seated members and historical threshold.
- R7: one batch implementation for Votes, both timelines, impact and proposal detail.
- R8: local fixtures, governance sign-off and Preview/mainnet comparison.

Slices: types; calculator with ledger rules/tests; batch source and consumers;
full verification and review.

## Decisions and blockers

Question window defaults: backend only; frontend redesign/deletion is #328.
Do not fabricate complete distributions from a rolling partial cache, or seated
committee size from how many members voted. Unsupported historical distributions,
committee state and human sign-off remain explicit blockers. Preserve compatibility
fields for #328, but derive them in the same shared tally implementation.
The initial #320 change had no migrations or remote changes. #440 adds the
local committee schema below; a new direct node connection remains prohibited.

## Evidence and completion status

No assumption of complete data is enabled in the production adapter. It supplies
exact-epoch protocol parameters but **does not supply a complete evaluation
stake distribution, historical committee membership, threshold or confidence**.
Consequently every production stake percentage and committee seated count is
currently null. Pure calculator fixtures prove the arithmetic, not live coverage.
This is a blocked implementation draft, not a completed feature or rollout-ready MR.
Committee-update thresholds also remain null without historical confidence.

The JSON contract is flattened on every action. `yes`/`no`/`abstain` count cast
votes. Committee `seatedYes`, `seatedNo` and `seatedAbstain` instead partition
`membersSeated`: only eligible seated members count, and a member who did not
vote counts as No. The percentages use `seatedYes + seatedNo`, excluding
abstentions; the existing six-decimal truncation and zero-denominator 0%
convention are unchanged. The three seated counts are null whenever
`membersSeated` is null, and always null for DReps and pools. Production still
supplies `committeeMembers: null`, so it returns null seated counts until #440
supplies complete historical membership. The committee sentence in #328 uses
these fields, including “· N abstained” when `seatedAbstain > 0`; this API change
(#438) does not implement that row or alter cast counts.
`yesStakeLovelace` and its companions are decimal integer strings from the
stored vote, or an exact vote-epoch fallback (DReps only). They are not ledger
ratification weights. `yesPercentage`/`noPercentage` are effective ledger ratios,
including non-voters as No where the rules require it, and are returned only for
a complete same-epoch distribution. No source currently supplies those inputs.
`availability` explains missing inputs; `bootstrapPhase` and `securityRelevant`
are nullable when the governing evidence is missing. `tallyState` is unknown for
stale or missing lifecycle data, never a fabricated open state. UI adoption and
removing the old browser threshold/count fallback remain in #328. Do not release
this adapter with that old UI fallback and claim the displayed bars are ledger tallies.

Local verification on Node 26.13.1/pnpm 12.21.0: backend unit/SQL suites and
PostgreSQL/HTTP activity tests, queue unit tests, frontend unit tests, all package
format/lint/type checks and builds. Disposable PostgreSQL on port 55432 and Redis
on port 56379 were created solely for this run. Quota PostgreSQL and actual BullMQ
deferral checks pass, as do scheduler-migration and eight Python CI contracts.
No remote CI was watched or triggered manually. No production browser suite was
run for this backend/type-only change; live network comparisons remain blocked.

Full legacy e2e commands were also attempted: the backend app-bootstrap test
cannot load enum-bearing entity TS through TypeORM's runtime glob under Node's
strip-only loader, and the DRep-claim e2e file is wholly commented out (no suite).
The queue app harness also needs its broader application fixtures. These harnesses
are not claimed green. Browser-runner inventory contracts fail on the unchanged
target due to three missing timing measurements (directoryFigures, walletMessages,
unsavedChanges); no inventory or tests were disabled here.

The merged directory recovery fixture needed the signed-out wallet and two query
hook fixtures already used by the neighboring DRepsTable suite. Added those mocks
without changing or deleting any of its 26 assertions/tests. Initial dependency
reuse was replaced by isolated installs after observing a changing shared tree;
only the isolated full-suite results are evidence.

GitNexus impact paths are low risk: repository to DRep service/controller; legacy
timeline to DRep service; governance timeline to its callers; proposal detail and
voter impact to their controllers. The connector indexes a different filesystem
and rejects this local worktree path. Its default zero-change response is not
worktree coverage; manual full diffs, OCR rules and real consumer parity tests
supply that check. OCR 1.13.13 used; no helper reviewers or additional agents.

Remaining external requirements: complete authoritative historical DRep and pool
distributions (including activity/default votes), historical committee state,
human governance sign-off on epoch semantics, and three-action GovTool/AdaStat
comparisons on Preview and mainnet. Keep the MR Draft and #320 unchanged.
Only later, after those gates, a human may run app-preview and production, the
existing manual deployment jobs. The indexer deployment jobs are downstream
pipeline-triggered, not manual jobs for this change. Nothing was deployed.

Time tracking: Not logged: fix. The ticket explicitly requires correcting existing
stake calculations and duplicated/dropped tallies; the workflow says to treat
mixed/uncertain work as a fix. No separate inline-review entry.

## Committee epoch integration (#440, blocked Draft)

Implemented on `feat/440-committee-epoch-state`, based on `release/2.0.0` at
`c3eb96c9`. Contract and R1-R8 are in
[committee epoch state](../specs/committee-epoch-state.md). This is storage and
consumption infrastructure, **not a completed history source or live rollout**.

### Storage and reader

Migration `1795975800000-CommitteeEpochState` creates a network/epoch header
(complete flag, expected member count, source, rational threshold, confidence)
and per-cold-credential members (current hot key, exact prior vote identifiers,
term expiry and resignation). Entities and validation contracts are mirrored in
both packages and checked for drift. The network is part of both primary keys.

`CommitteeStateWorker` is an internal BullMQ persistence boundary. It validates
an entire envelope before writing, serializes concurrent replays with a
transaction advisory lock, replaces members and publishes completeness in the
same transaction. Invalid/short/failed envelopes leave prior complete state
untouched. There is **no producer, recurring schedule or HTTP enqueue route**.
A future approved producer must prove the full member and hot-key history before
setting complete, and backfill from the first stored evaluation epoch per network.
Neither member counts nor the complete flag establish source authenticity by
themselves; Redis job producers must remain trusted.

The shared loader still uses two database queries: actions first, then votes
and exact-epoch committee snapshots in one packet. An incomplete, wrong-network,
wrong-epoch or ambiguous set makes members, threshold and confidence all null.
Eligibility includes the expiry epoch itself, requires a hot key and excludes
resignation. Exact old vote identifiers map to the same cold member; the first
vote in descending chain order counts once. Cast counts remain unchanged for
compatibility; #438 separately owns the seated Yes/No/Abstain fields. DRep/pool
stake distributions are still outside this change (#441/#442).

### Source evidence and activation

Superseded: the API now reads the committee from the gateway and falls back to the
members kept in code on Mainnet. Current rules and activation are in
[committee epoch state](../specs/committee-epoch-state.md#direct-gateway-reads-5-december-2026).
The text below records the state on 29 November 2026.

No historical provider is selected. On 29 November 2026, both public Koios
network endpoints answered, but [committee_info SQL](https://github.com/cardano-community/koios-artifacts/blob/c202fce5c499b117538f1886c7a9a207cfe2707b/files/grest/rpc/governance/committee_info.sql)
has no epoch parameter and selects the latest committee and hot-key registration.
The [mainnet schema](https://github.com/cardano-community/koios-artifacts/blob/c202fce5c499b117538f1886c7a9a207cfe2707b/specs/results/koiosapi-mainnet.yaml)
and [Preview schema](https://github.com/cardano-community/koios-artifacts/blob/c202fce5c499b117538f1886c7a9a207cfe2707b/specs/results/koiosapi-preview.yaml)
confirm current-only committee_info; committee_votes is vote history, not member
history. Public limits documented at that revision: 100 calls per 10 seconds per
IP, 1000 rows per page, 429 cooldown 60 seconds and 30-second query timeout.
The [Blockfrost committee API](https://docs.blockfrost.io/#tag/cardano--governance/GET/governance/committee)
also describes the currently active committee. None of these is silently used
as historical state. No direct node/db-sync connection or infrastructure change
was made.

Both services leave `COMMITTEE_SNAPSHOT_NETWORK` unset by default. Setting it to
`preview` or `mainnet` opts into that network's internal jobs and reads. Mainnet
reads additionally require `COMMITTEE_EPOCH_SEMANTICS=closing_epoch`, **only after
human sign-off** on the existing closing/current-epoch rule, real stored-vote
identifier matching, and explorer comparisons. Invalid/unset activation fails
closed. These settings are not added to deployed values. There is no current
source capable of generating the trusted jobs, so do not enable them yet.

### Verification and remaining acceptance

Node 26.13.1 / pnpm 12.21.0, isolated installs. Final suites run one package at a
time with six workers total: backend 819, queue 141 and frontend 2065 unit/SQL
tests pass. PostgreSQL 17 on an owned disposable port exercises migration
up/down, two-query reads across 30 actions/two epochs, network isolation,
concurrent replay and rollback after member insertion fails. Targeted new tests
cover expiry, resignation, no hot key, hot-key rotation, completeness and stored
no-confidence thresholds. Existing shared-consumer parity tests pass.

All three package format checks, lint commands, type checks and production builds
pass. Existing repository-wide lint warnings remain; changed committee files
are warning-free. Backend HTTP suites have 57 passing tests. The full legacy API
harness still fails its app bootstrap and a wholly commented DRep-claim file has
no suite; the queue app harness also lacks its full DB/Redis fixtures. The same
failures were reproduced on the unchanged target in an isolated baseline
worktree. No tests or rules were disabled. No browser suite was run for this
backend-only change. Remote CI is not checked.

Open blockers (R6/R7): approved complete historical source; production backfill
on Preview/mainnet; real proposal_votes encoding and hot-key lineage evidence;
human governance sign-off; three closed-action GovTool/AdaStat comparisons per
network (zero of six claimed). The MR stays Draft and #440 status stays unchanged.
Possible concurrent-loader conflict with #442 must be reconciled before merge.

Manual deployment jobs remain app-preview and production, **not runnable for
this Draft**. Only after the source/acceptance gates are met should a human
schedule release deployment and smoke checks. No merge, deploy, pipeline trigger
or remote infrastructure changes occurred.

## #442 pool epoch storage and guarded reads (29 November 2026)

**Partial implementation, Draft only. Live pool percentages remain unavailable.**
The current native Koios history contract supplies voting stake, but not historical
reward-account defaults. No default is inferred from today's delegation. This does
not complete #442 or remove #320's data/sign-off gates.

### Storage and loading

Migration `1795979000000-AddGovernanceStakeEpochs` adds shared DRep/SPO epoch
headers (`governance_stake_epochs`) and members
(`governance_stake_epoch_members`), with matching entities in both packages. Amounts are bigint lovelace. `default_vote`
has four distinct states: `none`, `abstain`, `no_confidence`, and NULL (unknown).
The epoch becomes complete only when its authoritative expected count matches
unique validated rows and every default is known. An unknown default never means
`none`. Epoch replacement and its marker use one transaction. Complete snapshots
are immutable; a later incomplete replay cannot downgrade them.

`stake-epoch-source.ts` shares one batched completeness check and a bounded
60-second per-DataSource cache between DReps and pools. The loader does not read
the rolling `drep_epoch_stake` as a complete distribution. #441 can populate the
same schema and reuse this reader; #442 does not implement its producer.
Missing/corrupt/unavailable epochs stay null and missing reads are retried;
a failed database read logs one warning per batch.
Twenty actions at one evaluation epoch require three database queries, not one
per action: actions, vote facts and the shared distribution batch. With activation
off the original two-query behavior remains.

Pool IDs from stored distribution and votes normalize to canonical bech32
`pool` IDs, accepting either a 28-byte key hash or bech32 representation. Latest
votes are deduplicated across those aliases before calculation. An unreadable
pool voter retains its cast-vote count but blocks that action's pool percentage.
Real `proposal_votes` rows were not accessible in this run, so live identifier
reconciliation is still required.

The existing closure/current evaluation convention is unchanged. Ratified,
dropped or expired epoch wins; enactment-only uses enactment minus one, and open
actions use the chain tip epoch. The backfill starts at the earliest stored action
evaluation epoch and covers through the current epoch. Whether the ledger needs
snapshot N or N-1 still needs human governance sign-off before mainnet activation.
The lookup remains centralized in `loadGovernanceTallies`, not in persisted rows.

### Source evidence and ingestion

Checked the [current Koios OpenAPI](https://github.com/cardano-community/koios-artifacts/blob/main/specs/results/koiosapi-mainnet.yaml)
and [history SQL](https://github.com/cardano-community/koios-artifacts/blob/main/files/grest/rpc/governance/pool_voting_power_history.sql).
`pool_voting_power_history` returns only `pool_id_bech32`, `epoch_no`, `amount`.
Read-only discovery with `Prefer: count=exact` returned 468 pool rows for Preview
epoch 1000 and 2937 for mainnet epoch 550 (one sample row read on each network).
These are discovery observations, **not** full snapshots or tally comparisons.
`pool_info.reward_addr_delegated_drep` is documented as current. Account update
history supplies delegation transaction hashes, not targets. Reconstructing the
reward account in force, certificate targets/order and epoch-boundary state needs
a verified source contract; it has not been implemented or guessed.

Koios documents pages capped at 1000, a burst limit of 100 requests per 10 seconds,
a 60-second throttle cooldown and a 30-second server query timeout. The reader
requests exact counts with stable pool ordering and sequential pages, checks
ranges/count consistency, epoch, IDs, duplicates, amount bounds and total supply,
limits response bytes, and sends no gateway project ID. Throttling, outages and
authentication failures set an in-process back-off from Retry-After (at least 60
seconds; one hour for authentication), and later stake runs skip the source until
then. Its own request timeout is 15 seconds. Public hosts are for discovery, not
indexing: every public `koios.rest` host is rejected by this worker. It requires an
operator-provided, same-network native endpoint with indexing capacity. No endpoint or credential
was configured on a deployed environment.

Checked the [current Blockfrost OpenAPI](https://github.com/blockfrost/openapi/blob/master/openapi.yaml).
Its pool history exposes active stake (documented as the snapshot of live stake
two epochs earlier), not this complete governance voting/default distribution.
No new direct node or db-sync connection was added. The actual gateway's deployed
extensions were not inspected; an authoritative additional endpoint remains a
possible alternative, not a claimed capability.

The existing hourly stake job calls `PoolStakeSync` only when
`KOIOS_POOL_HISTORY_URL` is configured. At most three previously unrecorded epochs
are read per run. All network reads for an epoch finish before its replacement.
Pool history is optional enrichment: any read or write failure is logged as a
warning and stops that run's backfill at the failed epoch, but never fails, defers
or rolls back the DRep stake batch. The epoch write runs in a savepoint inside the
batch transaction, so a failed write leaves the batch's other work intact. A short,
failed or count-changing read creates no epoch header or completion marker.
Stored stake-only epochs are not repeatedly fetched by this adapter: it cannot
improve their unknown defaults. A verified default source must enrich those
incomplete epochs before activation. The supplied adapter always stores unknown
defaults and therefore **cannot publish a complete pool epoch**.

`GOVERNANCE_STAKE_TALLIES_ENABLED` is off by default. Enabling it alone cannot
produce percentages from these incomplete snapshots. Leave it off until source,
identifier, epoch semantics and live comparison gates pass. This native Koios
history path is a narrow opt-in exception to the existing Blockfrost routing
pattern, as contemplated by #442; the Blockfrost client/fallback is unchanged.

### Verification and remaining gates

- Test-first source, writer and loader fixtures cover exact-count paging,
  unknown versus verified-none defaults, short/failed reads, duplicates, bigint
  bounds, atomic replay/rollback, and cross-request/epoch cache isolation.
- PostgreSQL tests execute the migration up/down/up, constraints, count gates,
  atomic replacement and backfill SQL on an isolated database.
- Integrated tally fixtures cover no-confidence defaults, ordinary non-voters,
  hard forks, bootstrap and non-security parameter changes. These prove arithmetic
  and adapter wiring, not live data accuracy.
- Local unit/SQL suites, package format/type/build checks and focused changed-file
  lint pass. Repo-wide lint has pre-existing warnings, not new changed-file ones.
- HTTP activity, timeline and notes checks pass with disposable PostgreSQL/Redis.
  Full e2e commands are not green: the API app harness hits Node's strip-only
  enum loader on the unchanged Attachment entity; the claim test has no suite;
  the queue's unchanged root-path harness expects a route the app does not expose.
  Browser inventory also retains the target's missing `Preferences/formatting.cy.ts`
  timing. These were not disabled or changed by #442.
- GitNexus's connector cannot analyze this isolated clone; its missing newer tally
  symbol and rejected local worktree are not zero-change evidence. Direct caller
  inspection, full diff/OCR review and local tests supply the available coverage.
- The linked tally design attachment returned HTTP 404. The ticket, current specs,
  implementation note, upstream contracts and pinned ledger rules were available.

Still blocked: approved indexing-capable endpoint; complete historical defaults;
real pool-voter identifier reconciliation; actual backfill on both deployments;
human epoch-semantics sign-off; three closed pool-voted actions on Preview and
three on mainnet matching GovTool or AdaStat Yes to one decimal. No comparison
result is claimed. Keep this MR Draft and the issue unchanged. Only after those
gates may a human run the existing manual `app-preview` and `production` jobs.
No CI job was manually triggered, watched, merged or deployed by this run.

## Complete DRep snapshot boundary (#441, 29 November 2026)

Target `release/2.0.0`; requirements and source decision are in
[the DRep epoch spec](../specs/drep-epoch-stake.md). This is a **partial, disabled
implementation**, not an approved live source or a completed backfill.

### Storage and ingestion

The existing shared `governance_stake_epochs` and member tables hold DRep rows,
including registered zero-power DReps, explicit historical activity and both
`drep_always_abstain` and `drep_always_no_confidence`. Amounts stay bigint lovelace.
Append-only migration `1795986000000-AddDRepEpochProvenance` adds a DRep-only
provenance table with the network and independently obtained expected total.
It does not promote or rewrite any old rolling or epoch rows.

The internal BullMQ `drep-stake-epoch` worker accepts the `DRepEpochSnapshot`
contract. A trusted producer must supply the entire registered set and independent
control count/total, not derive both controls from a partial response. The worker
validates counts, total, supply bounds, activity, both automatic options and
CIP-105/CIP-129 aliases before any database write. Automatic options must be active.
The CSL parser canonicalizes regular credentials to CIP-129. The existing tally
alias contract uses the credential hash, so a key/script hash collision is rejected
conservatively rather than silently merged. Contract copies in API and queue are
byte-for-byte checked by a retained test.

An advisory transaction lock serializes ingestion of an epoch. Rows, complete
marker and provenance commit together; final-provenance failure rolls them all
back. Complete epochs are first-write-wins and immutable, including a replay with
a different member allocation but the same total. Different-network/total replay,
or a legacy complete marker without provenance, is rejected. Such a legacy epoch
requires an explicit, separately reviewed repair, not automatic promotion.
No public ingestion endpoint, scheduler, new node/db-sync connection, or deployed
configuration change is added. Redis producer access is the trust boundary;
shape/control validation alone does not authenticate ledger history.

### Reader and epoch behavior

The shared reader now requires DRep provenance, matching count and total, explicit
activity and both options, even if an old header says complete. Missing or invalid
sets stay null. Pool parsing is unchanged. One distribution query batches both
bodies and all distinct epochs. A twenty-action page across two closed epochs
uses three queries total with committee reads off: actions, votes, distributions;
repeat reads use two while distributions are cached. With committee reads on,
the existing vote/committee envelope replaces the vote query, still three total.
No per-action distribution query is introduced. Missing DRep snapshots are retried;
confirmed ones expire after 60 seconds in the bounded per-DataSource cache. Cache
policy includes network and mainnet semantics so changing a gate cannot reuse a
previous policy's data.

`DREP_SNAPSHOT_NETWORK` must match the database chain (`preview` or `mainnet`) on
both the worker and API; both `.env.example` files list it beside the committee
gates. The API reuses the committee's network-gate helper (`snapshot-network.ts`). Existing `GOVERNANCE_STAKE_TALLIES_ENABLED=true` is also
required for reads. Mainnet additionally requires
`DREP_EPOCH_SEMANTICS=closing_epoch` **after** human sign-off. Values remain unset
by default. Closing/current lookup remains centralized and unchanged: closed
actions read their evaluation epoch; only open actions use the chain tip. Neither
vote power nor `drep_epoch_stake` fills a missing distribution. Persisted rows are
keyed by their source epoch, so an approved N versus N-1 decision changes the lookup,
not stored history. No sign-off is claimed.

### Source audit and blockers

Read Koios mainnet and Preview OpenAPI plus history, summary and info SQL at
[artifacts c202fce5](https://github.com/cardano-community/koios-artifacts/tree/c202fce5c499b117538f1886c7a9a207cfe2707b).
`drep_voting_power_history` returns ID, epoch and amount only. Its `_epoch_no`
filter uses the left-joined distribution row, omitting a registered zero-power
DRep without one. `drep_epoch_summary` counts/sums the same distribution table;
it does not prove all registered DReps or their activity. `drep_info.active` is
current, not historical. Do not combine current activity with old stake or infer
activity from positive voting power. No Koios indexing adapter is enabled.
Koios's documented public limits are irrelevant to production ingestion here:
there is no historical polling path. An eventual adapter still needs an approved,
same-network indexing-capable source and request-budget/rate-limit review.

The [current Blockfrost OpenAPI](https://github.com/blockfrost/openapi/blob/master/openapi.yaml)
lists DRep info, delegators, metadata, updates and votes, but no complete epoch
stake/activity distribution. Deployed gateway extensions were not inspected; a
verified additional endpoint is still an option. The pinned Ratify.hs DRep rules
linked above were checked again. The ticket's tally-design upload returned 404;
current specs and its written criteria were available.

`DREP_BACKFILL_EPOCHS_SQL` is tested missing-epoch selection for a future trusted
producer, not a running backfill: oldest evaluation epoch first, at most three
missing epochs per batch, up to a validated chain tip. It selects only epochs
without a complete header: a complete epoch is immutable, so one with missing or
other-network provenance is left to the reviewed repair above instead of being
reselected forever and stalling every batch. No source driver consumes it yet. Actual historical backfill on Preview and
mainnet remains blocked on an approved complete historical source/producer.
Also blocked: real proposal-voter ID reconciliation; human governance N versus
N-1 approval; three closed DRep-voted actions per network agreeing with
GovTool/AdaStat Yes to one decimal (**0/6 compared**). Do not activate from fixtures.

### Local verification and rollout

Retained tests cover bigint/zero/inactive rows, both automatic options, invalid
counts/totals/activity, alias duplicates, network/mainnet denial, atomic replay,
rollback, exact closing/current selection, missing-data nulls, and actual
PostgreSQL three-query pages. Fixtures prove wiring and arithmetic, not live data.
Package format, changed-file lint, type checks, unit/SQL suites and production
builds are checked locally. Repo-wide pre-existing lint warnings remain.
The activity, timeline and note HTTP suites pass with isolated PostgreSQL.
Full legacy app e2e harnesses remain blocked on their broader DB/Redis setup and
the API claim file contains no suite; failures reproduce on the unchanged target.
Browser-runner inventory still reports the pre-existing missing
`Preferences/formatting.cy.ts` timing entry. No tests or rules were weakened.
GitNexus's index lacks the new shared reader and rejects this isolated clone;
its errors are not a clean impact report. Direct callers, OCR rules and full diff
review supply available coverage. Queue AppModule impact is indexed LOW: one
importer (`queue-backend/src/main.ts`), no indexed execution processes.

Keep the MR Draft and #441 unchanged until source/live acceptance gates pass.
Manual jobs `app-preview`, then `production` belong to a human after those gates,
not this disabled Draft. No job was manually triggered or retried, merged or
deployed; remote CI is not checked. No separate go-live time is billed now.
