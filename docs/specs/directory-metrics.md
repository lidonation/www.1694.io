# Directory governance metrics (#290)

Target: `release/2.0.0`. Extend the #261 response, not a second endpoint.

## Requirements and locked contract

- R1: `votingPowerConcentration: { top10, top25, top50, top100 }` contains
  percentages (0–100) of `votingPower.delegatedToDReps`. Use exactly the same
  represented snapshots and alias selection as the split; exclude both automatic
  options with `isVotingOption`. Empty/zero stake gives four zeroes.
- R2: `drepTurnout` contains `percentage: number | null`, `actionCount`,
  `windowEpochs: 6`, `denominator: 'epoch_snapshot' | 'current' | 'mixed' |
  'unavailable'`, `voteCount`, `storedPowerVoteCount`, `missingPowerVoteCount`.
  Window: chain epoch minus five through chain epoch, inclusive. Closing epoch is
  the earliest recorded ratified/dropped/expired epoch. Average each action's
  participating DRep power / active DRep power, not pooled votes across actions.
  Yes/no/abstain count once per alias-grouped DRep/action, keeping the latest
  on-chain vote (`block_time`, then `updated_at`). Other roles and automatic
  options do not count. The mean is rounded to six decimal places. No actions gives null and zero; missing chain epoch gives
  null with unavailable provenance.
- R3: Prefer each voter's stored vote power; fill nulls from that DRep's stake at
  the action's closing epoch (alias-aware). Never substitute current voter power.
  One missing weight makes the whole average null, retaining coverage counts.
  Historical denominators use the closing epoch's stored active flags and stake,
  not today's active flags. If no epoch snapshot exists use the current active
  DRep total, with `denominator: current` (or mixed) in the response. A nonpositive
  denominator or per-action share above 100% gives null rather than fabricated
  zero or clamping. No remote backfill or sync mutation.
- R4: Preserve `totalRegisteredStakeAddresses` and its exact distinct-address query.
  Its display label is **Addresses delegating to DReps**. It is not a count of all
  registered stake addresses; automatic-option addresses can be included because
  the delegator indexer iterates every DRep row. Directory rendering is #292.
- R5: Cache the whole consistent response for five minutes and coalesce concurrent
  loads. Retry failed loads; bound analytics SQL to the six-epoch action window.
  A failed turnout query returns `denominator: unavailable` with a null
  percentage and leaves the other figures intact, like treasury.
- R6: Test math, aliases, voting options, turnout coverage and window boundaries,
  SQL-backed HTTP response, distinct addresses, cache expiry and failures.

## Provenance and rollout limitations

The epoch table stores `(drep_id, epoch_no, amount_lovelace, active)` without a
retention purge in the stake worker. It is populated incrementally per DRep; the
schema alone does not prove six complete deployed epochs. Deployed vote-power
coverage, epoch completeness and automatic-option delegator counts must be audited
on Preview before trusting the figure. Read-only cluster access does not permit
SQL execution, so do not claim these were measured. No completion marker exists
for historical epoch snapshots; the historic denominator describes stored rows,
not a verified complete ledger snapshot. Response coverage counts make missing
voter weights visible. Current-denominator fallback is explicitly approximate.

Existing README, CONTRIBUTING, AGENTS, CLAUDE, release dependency notes, #261
contract, UI spec 05 §3.1/§15, related ticket bodies and #261 MR consulted.
CLAUDE references `.claude/docs/project-constitution.md` and `.claude/docs/specs/`;
neither exists in this checkout or applicable parent workspace. This document and
the checked-in directory spec are the implementation contract.

## Verification / handoff

Run backend Vitest, full typecheck, lint, Prettier and production build; run the
PostgreSQL tests with `METRICS_TEST_DATABASE_URL` on a disposable local cluster.
No migration, environment variables, manual job triggers or deployment required
by this diff. Normal `app-preview` / `production` promotions remain human-owned.
On Preview compare top10 against the first ten alias-deduplicated directory rows
sorted by power, at the same represented epoch. Inspect `drepTurnout` coverage and
its denominator basis before displaying a percentage.
