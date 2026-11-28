# Voter impact API #322

Started 2026-11-28T19:51:15Z. Target release/2.0.0.

## Contract and sources

Read #322 and its notes, linked build/spec tickets, AGENTS, CLAUDE, GEMINI,
README, CONTRIBUTING, package guidance, release stack decisions, activity spec
07 sections 6 and 16.3–16.4, #303/#319 implementation notes, relevant entities,
current delegation loader, vote freshness and tally loaders, and both timeline
writers. No .claude project constitution or .spec directory exists in this clone.
The tracked docs/specs specification applies; no unrelated checkout was edited.

R1: match observed delegation periods to cast DRep votes, never today's snapshot
joined to every historical vote. R2: block time/epoch, DRep name/ID and period,
unknown time excluded for stake lookups; rationale omitted. R3: validated optional
DRep filter and distinct action counts before pagination, current target explicit.
R4: automatic periods retain their kind but invent no cast vote. R5: never infer
never-delegated from missing observations; distinguish unknown history. R6: reuse
#319 freshness and #320 tallies. R7: ratification/expiry/drop-boundary aggregates
must not substitute latest votes for historical votes. R8: typed frontend request,
filter-aware query cache, explicit compatibility for identity inputs.

List boundaries provisionally use certificate block times, half-open [start,end).
The voting-power epoch-boundary interpretation still needs governance sign-off.
Observed certificate periods are not a claim of complete delegation history.
Unknown or sync-time boundaries cannot place a vote. Latest current target comes
from the same #303 loader, never from the last history row. A mismatch leaves the
last period unusable rather than pretending it runs until now.

One row is one observed DRep vote on an action. Two delegated DReps can cast on the
same action in different periods: keep both rows; totalItems paginates these rows,
summary.actions counts distinct actions and byDrep counts distinct actions for
that DRep. Per-DRep counts therefore need not sum to the distinct action total.
Summary is narrowed by the DRep filter, but periods and current target are not.

## Decisions and blockers

Question window defaults: ticket target; API/types/requests only, not #333 redesign.
Automatic options return periods only. Per-action automatic cards need a decision
on action eligibility; no artificial vote transactions are emitted.

The local timeline has no completeness marker and synthetic stops have epoch/slot
zero and sync timestamps. Latest votes overwrite replaced votes. Consequently
history.coverage is observed (not complete); an empty history is unknown, never
proof of never-delegated. Aggregates are null with historical_votes_unavailable,
not plausible zeros. Numeric seven-type and enacted-treasury cards remain blocked
on complete chain delegation and vote-at-boundary sources and governance sign-off.
No live database has been inspected; no complete historic figures are claimed.

DRep ID lookups remain a direct cast-vote list with no invented address periods.
Raw address/hex lookups are deliberately rejected with 400: the old implementation
selected an arbitrary delegator and could return another address's history.

The MR stays Draft while these ticket requirements remain blocked. No issue status
change, deployment, merge or time entry (this is correction of existing behavior).
