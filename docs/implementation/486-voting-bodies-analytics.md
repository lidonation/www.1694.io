# Voting bodies analytics (#486)

## Sources and scope

Started 2026-12-03T11:29:54Z. Target `release/2.0.0`.
Read #486, its linked #492/#415/#320/#477/#478/#272/#489 requirements and
comments, pinned analytics spec `5d57a5c6` section 7.2, root README,
AGENTS, CLAUDE, CONTRIBUTING, backend README, stack spec 07, implementation
notes for #320/#415/#476, analytics/tally/snapshot code, tests and CI.
The referenced `.claude/docs/project-constitution.md` and `.claude/docs/specs`
are absent. Bounded hidden-file/parent discovery found no applicable `.spec`
or additional instructions. The ticket and pinned approved spec supply the
feature specification. The tab UI belongs to #492, not this change.

## Contract

`GET /analytics/voting-bodies?from=599&to=671` uses the analytics controller.
Zod validates the shared epoch query; `analyticsPeriod` supplies the 73-epoch
default, future-end clamping, range ordering and 4096-epoch bound. Unknown
chain horizon returns 503. Cache-Control is `public, max-age=60`.
The response types live in `voting-bodies-analytics.types.ts`.

- `closedActions`: number whose voting closed in the inclusive period, or null
  if the action read failed. The closure expression is shared with #478:
  LEAST(ratified, dropped, expired, enacted); open actions are excluded.
- `turnout.points`: action ID, closing epoch, type, body, cast Yes/No/Abstain
  shares, turnout, threshold, denominator provenance and bounded reason codes.
- `votesByType.points`: equal-action averages. `closedActions` is the type's
  total, `eligibleActions` and `votedActions` both count actions on which the
  body could vote. `votedActions` means the spec's "voted on 2 of 6", not a
  count restricted to actions with at least one cast vote. `sharesRecorded`
  and `turnoutRecorded` expose the number with computable observations.
- All canonical types have rows even when none closed. Unsupported bodies are
  absent, never zero-filled. Pools are included for parameter changes only
  when the canonical tally identifies eligible actions.
- Percentages use 0-100 and six-decimal integer arithmetic before conversion.
  Each action counts once. No cast votes means null cast shares, not a
  fabricated distribution. Known denominator plus no votes means true 0%
  turnout. If any eligible action lacks a share/turnout, that average is null;
  the response never silently drops unavailable actions from its denominator.
- `committee.points`: each requested epoch, eligible seated members, protocol
  minimum, canonical threshold, members' cold credentials and term ends,
  soonest first. Missing snapshot/parameters yield null fields and reasons.
  Blockfrost serves `committee_min_size` as a string, so the minimum accepts a
  whole-number string or number and rejects anything else.
- Each series exposes source, first epoch on record, latest epoch, updated-at
  and complete/partial/unavailable status. Vote-series coverage timestamps
  refer to the closed-action sync checkpoint; per-point reasons carry gaps
  in underlying stake/member evidence. DRep source partial status is retained.
  A failed source is unavailable by name and does not erase independent data.

## Shared calculations

`calculateTally` alone owns body eligibility and threshold rules. Analytics
never uses its effective ledger Yes/No percentages: those include non-voters
as No and are not shares of votes cast. Immutable vote power, or the canonical
exact-vote-epoch DRep fallback, supplies cast weights. Committee explicit No
is seatedNo minus committeeDidNotVote, so an uncast vote cannot become No.
Cold/hot aliases and repeat votes use the shared `tallyVotesByAction` helper,
extracted without changing the existing action-page loader's behavior.
Committee expiry, resignation, hot-key authorization and eligibility follow
`committeeContext`, including excluding terms ended before closure.

DRep turnout is the actual #478 service result, not a copy of its arithmetic.
This preserves its historical snapshot and labelled current-denominator
fallback exactly. Committee turnout is explicit eligible-seat participation.
Pool turnout requires a validated complete closing-epoch distribution from
`loadStakeEpochs`; unavailable data has the reason
`complete_pool_snapshot_unavailable`. Numerators greater than the denominator
are unavailable, never clamped. Exact-epoch parameter loading uses the existing
shared bounded cache; a gateway's latest-epoch fallback is rejected.
Database reads are batched, with at most six parameter reads in flight.

## Coverage and decisions

No authoritative committee name source was found in the held schema. `name`
is omitted rather than guessed from a credential or a vote's metadata.
No fixed pool start epoch or completed backfill can be established from the
source code: the existing producer deliberately cannot publish complete pool
snapshots without verified historical defaults. No db-sync backfill driver
is present. No infrastructure or ingestion change was made here.
`coverage.poolSnapshotsFromEpoch` is the earliest complete header with matching
member count only after its distribution also passes the canonical validator;
it is null when gated off, missing or invalid. It is not a continuous-coverage
or deployment-activation claim. Every action still validates its own epoch.
Existing network/closing-epoch sign-off gates remain enforced, not enabled by
this endpoint. Live mainnet/Preview coverage was not claimed or tested.

## Traceability and verification

| Requirement | Durable tests |
| --- | --- |
| R1: validated period, freshness, isolated failures | SQL/HTTP spec: validation/clamping, lag/parameter mismatch, source failures, 503 |
| R2: canonical bodies/thresholds, cast-only shares | Unit and SQL/HTTP specs: info, security/non-security parameters, treasury, hot aliases, expired seats |
| R3: equal-action averages and eligibility counts | Unit spec: differently weighted actions, missing evidence, empty canonical types; SQL/HTTP counts |
| R4: action ID, closure and DRep parity | SQL/HTTP spec compares the real #478 service; unit shared-turnout fixture |
| R5: seats, terms, minimum, names absent | Unit and SQL/HTTP committee fixtures, expired member, exact-epoch miss |
| R6: incomplete pool epochs unavailable | SQL/HTTP invalidated complete header and unit unavailable-vs-zero fixture |

Tests were written and failed before implementation (missing arithmetic module,
missing HTTP route, and empty-period regression). New fixtures run against a
disposable PostgreSQL instance; each SQL spec owns temporary tables or a random
schema, and a single-connection fixture serializes its own queries. Existing
analytics and canonical tally consumer regressions are retained.
Full package checks and final review results are recorded in the MR Verification
section. New analytics code has no lint warnings. Existing unrelated lint
warnings and conditional integration-test skips are not hidden or weakened.
No remote CI was watched, triggered or retried manually. Manual jobs left to
humans: `app-preview`, `production`, and optional `weblate_screenshots` when their
protected release conditions apply. This endpoint needs no migration or new
configuration, and no deployment was performed.

GitNexus impact requests could not resolve the newer analytics/tally symbols;
its server indexes a different filesystem and rejected this checkout in
`detect_changes`. Zero output from that connector is not treated as coverage.
The full local diff, OCR per-file rules and regression suites supply the review.

The full frontend suite exposed an unchanged regression assertion in
`cycleProposals.test.tsx`: its before count included all funding-group reads,
while its after count included only the detail endpoint (excluding cycle
figures). The retained regression now uses the same prefix predicate before
and after, protecting all cycle-only metadata against discovery-edit refetches.
Application code and assertions about the mounted summary remain unchanged.
The failing test was reproduced in isolation before this fixture correction.

After rebasing onto target 5722b112, another target-only fixture waited on a
non-unique page-wide `39` in `CycleSummaryPage.test.tsx`. Its two tests now wait
for their actual contract: the loaded Reached the chain card, and the resolved
summary request respectively. All four-card contents, source dates, cache-read
counts and scope assertions remain. The component-gallery axe check timed out
only during concurrent full build/test load, then passed with one worker. The
final frontend pass uses two workers without a concurrent production build;
no timeout, retry or assertion was weakened.
