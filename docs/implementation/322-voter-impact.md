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

## Local verification and review

Backend full Vitest with METRICS_TEST_DATABASE_URL on a pg_virtualenv disposable
PostgreSQL cluster: 769 tests, including the SQL suites. Frontend Vitest: 1,432.
Queue with SQL enabled: 128. Maximum six test workers, suites run sequentially;
pg_virtualenv drops its own cluster after each command. Package type checks and
production builds passed (backend build:prod, frontend build, queue build).
Package lint has zero errors; pre-existing warnings remain outside this change.
All newly introduced impact files are lint-clean. Changed files pass Prettier.

The separate backend test:e2e command is red: activity fixtures require
ACTIVITY_TEST_DATABASE_URL, the legacy drep-claim file has no test suite, and the
full AppModule health test times out without app infrastructure. These files were
not disabled or weakened. The activity HTTP E2E was then rerun with an isolated
ACTIVITY_TEST_DATABASE_URL and all 12 tests passed; the full legacy command still
has the empty claim file and full-app bootstrap gate. Full browser E2E and live
Preview/mainnet acceptance were not run. They remain explicit gates; no full-suite-green claim is made.

Inline adversarial review used OCR v1.13.13 file rules plus manual review of
excluded tests. GitNexus service impact is low (one controller caller); hook impact
is low (Impact page caller). The connector cannot inspect this isolated clone,
so detect_changes returns a worktree mismatch, not a clean result. Full local
file/caller diff review is the fallback. No unrelated code was changed.
Nested ternaries and a loose null comparison found by the rules pass were removed.
Target refreshed again before MR creation: e10af41a, unchanged since checkout.

## Review fixes (MR !667)

Vote lookup now resolves candidate voter IDs (direct ID, stored hex aliases, or
usable period targets) before reading proposal_votes, so the voter index serves
both modes; the previous join-dependent OR predicate forced a sequential scan
(about 0.35-0.95 s on 200k synthetic votes, about 2-3 ms after). A PostgreSQL
test asserts the index condition. Stake lookups read the current delegation and
observed history in parallel. The period builder shares one alias-key helper.
The frontend request omits a blank DRep filter instead of sending a value the
API rejects with 400.

## Acceptance gates

Complete chain delegation/stop history with a completeness signal is required
before history can be complete or an address can be labelled never delegated.
Retained vote revisions and authoritative boundary data are required for seven
numeric by-type rows, exact replacement-vote attribution, and treasury amounts.
Unknown/missing boundary epochs must remain unavailable, never guessed.
Governance sign-off is still required for effective epoch boundaries and ledger
meaning. Same-block certificate/vote order is not present in the timeline entity;
ambiguous same-block matches are conservatively excluded. Automatic per-action
cards and the #333 page redesign/partial-data presentation remain separate gates.
Manual deployment jobs are app-preview and production; neither was touched.
Do not deploy this Draft. No migration, secret or remote infrastructure changed.
