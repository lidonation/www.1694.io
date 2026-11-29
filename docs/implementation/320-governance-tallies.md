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
No migrations or remote changes; never create a new direct node connection.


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
