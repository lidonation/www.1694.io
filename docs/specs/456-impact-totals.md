# Voter Impact totals (#456)

Target release/2.0.0. Ticket #456 and spec 07 §16.4 are the specification.
Read root AGENTS/CLAUDE/GEMINI/README/CONTRIBUTING, release stack decisions,
#322/#455 implementation contracts, linked #333/#455/#457/#466 and comments.
Referenced constitution and .claude specs/.spec are absent in this checkout and
its project parent. No adjacent private project guidance applies.

## Requirements / locked contract

- R1 Retain all DRep vote revisions, tx/index/block time/slot/epoch, separately
  from proposal_votes. Use the #455 optional db-sync source, not a latest-vote API.
- R2 Read authoritative lifecycle epochs in the same source snapshot; repair
  matching local Proposal rows. Missing closed-action boundaries withhold totals.
- R3 Count once at start of ratified/expired/dropped epoch; certificates and votes
  in that epoch are after the boundary. Open actions use snapshot-current DRep
  and vote. Automatic/none excluded. Optional DRep filter applies to both cards.
- R4 Seven byType rows: type, yes/no/abstain/noVote/total. Enacted treasury only,
  under ratification attribution, full recipient sum once. Lovelace stays string.
- R5 Incomplete address/vote/boundary history returns null with per-card reason,
  never fabricated zero; independent treasury amount failure preserves byType.
- R6 Bound and cache lazy reads by address/network, atomic receipt + vote storage,
  no global backfill. Backend/frontend contracts and request regression agree.

API adds byTypeReason/treasuryReason while preserving summary reason. Existing
clients tolerate these additive keys. Numeric rendering is #333, not this API task.
Direct DRep list keeps legacy semantics and totals remain not_applicable.
Governance interpretation sign-off remains outside this ticket, as explicitly stated.

## Slices

1. Contract/spec. 2. Source snapshot, storage and boundary aggregation + PostgreSQL
regressions. 3. API wiring, frontend request and operations docs. 4. Full checks
and inline lido-pr review.

## Verification and release gates

Full package tests and builds pass locally. Full HTTP suite has 81 passing tests;
existing AppModule bootstrap timeout and empty claim suite remain blockers. No
introduced tests were skipped. Remote CI is not checked. Live lifecycle coverage,
source retention/schema on Preview and mainnet, and named Preview address
comparisons remain human rollout gates. Native ledger interpretation sign-off
is still separate. Numeric UI rendering remains #333. No merge or deployment.

The aggregate snapshot adds its own source read to #455's delegation snapshot on
a cold API request: both bounded source budgets can be incurred. Each is atomic
internally; totals use the aggregate snapshot's own certificates and revisions,
not certificates from an inconsistent second snapshot. An observed/unknown
#455 history still prevents the API from publishing aggregates.
