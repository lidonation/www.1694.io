# Automatic Impact actions (#457)

Base/target: release/2.0.0. The issue is the implementation specification.
Read AGENTS, CLAUDE, GEMINI, README, CONTRIBUTING, frontend README, specs 03/07,
activity spec 07 sections 6, 7.2, 16.3–16.4 and 21, implementation 322 and
chain-history specification 455, plus linked issues 322/333/455/456/466 and notes.
The referenced constitution/.claude specs/.spec are absent in this fresh clone
and its project parent. Linked design attachment downloads returned 404; the
tracked approved spec is authoritative for this API-only scope.

## Locked requirements and contract

- R1: usable automatic periods list actions evaluated at a recorded ratification,
  expiry or drop boundary inside the period. Ratification takes precedence over
  later lifecycle changes. A certificate in epoch E takes effect for this list
  at boundary E+1; a stop in epoch F includes boundary F. Thus start_epoch <
  boundary_epoch <= end_epoch. Unknown boundaries cannot establish membership.
- R2: a current usable automatic period additionally lists known-open actions:
  no recorded terminal state, known expiration at/after the known chain epoch.
  Missing chain epoch withholds open rows, not recorded closed rows. Past or
  unusable periods do not gain open actions.
- R3: counted rows have row_kind=counted and vote=counted_abstain/counted_yes/
  counted_no. Always no confidence yields counted_yes only for no_confidence;
  every other type yields counted_no. voter, drep_id, drep_name, vote_tx_hash,
  time_voted and epoch_no are null. view is null too: the automatic identity is
  in delegation_period, not a purported DRep. counted_epoch is the evaluation
  boundary (current chain epoch for open actions), never a vote epoch.
- R4: cast and counted rows use one list and pager. Sort by epoch descending,
  then cast block time descending (the boundary opens its epoch, so it is listed
  after that epoch's cast votes), proposal ID, target key, period ID. Unknown cast times remain last. The
  deterministic tie-breaks prevent duplicate/omitted rows across equal-time pages.
- R5: summary.actions counts distinct actions across the whole filtered list;
  byDrep/dreps include cast votes only. byAutomatic is an array of {kind, actions,
  is_current}, grouped by option (distinct actions, not repeated periods).
  The drep filter and direct DRep mode exclude counted rows.
- R6: no writes to proposal_votes, no invented vote transaction/date, and no
  change to aggregates or their independent boundary attribution in #456.
- R7: backend/frontend row and summary types agree. ReferenceVote gains
  countedYes/countedNo; label strings and automatic card adoption remain #333.
  Existing rationale controls must not offer a counted row a vote transaction.

## Slices and test plan

1. Contract (this document).
2. PostgreSQL union/list/summary plus API mapping and frontend types: retained
   SQL tests for every terminal boundary, start/end edges, current/past/open,
   unusable periods, mixed A/automatic/B pagination and filters; service/mapping
   tests for null provenance, freshness and unchanged aggregates.
3. Full package checks, inline adversarial review, refreshed target, one MR.

## Decisions and release gates

Question window: ticket branch and API/types scope; no answer changed defaults.
No schema, sync writer, migration, credentials or runtime configuration changes.
Source coverage remains the existing complete/observed contract, not a new claim
of full history. Governance review of automatic wording remains #466; frontend
strings/cards remain #333. No live database or Preview addresses inspected.
