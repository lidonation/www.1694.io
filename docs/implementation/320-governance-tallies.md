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
