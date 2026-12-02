# Budget poll close snapshots (#373)

Target: `release/2.0.0`. **Draft, not production-complete.** Implements immutable
storage, local close-boundary power capture, final/pending reads and queue publication.
It does not establish a deployed upstream close producer or a complete authoritative
cycle-to-poll map. Those are release blockers, not permission to sample later.

## Boundary and contracts

The new migration installs a trigger on `funding_cycles`. An existing `open` or
`ongoing` cycle becoming `closed`, under a `drep-poll` mechanism, freezes **every
locally indexed DRep** in one SQL aggregate, the cycle threshold and the database
occurrence time. All indexed epoch references must agree and be present to name
an epoch; otherwise it remains unreferenced and cannot be staged as final.
A common epoch is not proof of completeness or freshness of the chain index.
The real producer must establish both before a production final result is justified.

The trigger is in the transaction changing the record, so rollback also removes
the close event. A delayed or retried queue job never resamples voting power.
Already-closed imported cycles, including the seeded 2025 and 2026 records, are not
backfilled. Re-imports do not overwrite an existing event. This database transition
is the service's **recorded** close, not proof it coincided with the actual upstream
close. A late editorial update alone must not be presented as that proof.

`BudgetCloseCapture` is the locked materialization contract.
`stageBudgetCycleClose(manager, group, cycle, polls)` is an internal producer hook,
not an HTTP route. It accepts a complete normalized close response set only in the
very transaction that recorded the close (`close_txid = txid_current()`), while the
cycle is closed. Later reads cannot be staged for that old event. The caller must
coordinate/fence upstream closure and the complete response set, including every
poll and retained withdrawn response, through that transaction. A successful
fixture call is not a real source implementation. **No production caller of this
hook is registered on this branch.**

The source adapter must establish exact proposal/poll/cycle membership and absence
of deleted records before calling the hook. Do not populate it from an operator
JSON file, poll counters, an aged cache, or a later fetch. It must not bypass the
missing cooperating-writer authority documented in [474](474-budget-authorities.md).
The ordinary cycle context also remains owned by the funding-cycle integration;
this MR does not infer a permission from dates or an incomplete proposal map.

## Immutable publication

`budget_cycle_close` freezes powers/reference/threshold. `budget_cycle_capture`
holds fully materialized final results. The queue's `budget-snapshots` scheduler runs
once per minute and calls `finalize_budget_cycle_snapshots(50)`. Each cycle's
snapshot marker and every one of its poll results publish together in a
subtransaction, using row locks and `SKIP LOCKED` for concurrent workers. A second
run changes nothing. A failing cycle rolls back whole, stays pending with a database
warning, and does not block later cycles. The staging hook refuses a poll ID that
another close already captured. All four tables reject updates and deletes.
A power-only event has no result capture and is never published by the job.

`materializeBudgetClose` is the one writer of final per-DRep rows. BigInt arithmetic
preserves six-decimal ADA and truncates shares to four decimal places. Unknown
power stays null and contributes to the side's explicit unknown count, not known
power. Zero known total has no shares. Duplicate DRep aliases/response IDs and
malformed/partial normalized records are rejected, not silently counted twice.

Only returned close-time responses enter a stored list. A retained withdrawn row
is marked `withdrawn: true`, has no power/share and contributes to no count/total.
A response deleted before close has no row, receipt or synthesized history in
these snapshot tables. No `poll_yes`/`poll_no` counters are used. A response present
at the verified close stays in the immutable final even if upstream changes later.

## Reads

`BUDGET_SNAPSHOT_READER` is registered by `BudgetSnapshotsModule`.
The public tally checks the local proposal final **before any upstream lookup**.
A stored final survives changed/deleted upstream polls, outages and delegations.
It carries `state: final`, `snapshot`, `snapshotReference` (id, epoch, capturedAt,
source), the frozen threshold, both sides, total and per-DRep rows.
All poll results can be stored, including multiple polls per proposal. Explicit
`read(proposalId,pollId)` is isolated by both identities. If a proposal has more
than one final poll, the default proposal reader refuses with 503 rather than
inventing which poll is current. The production mapping must settle selection.

Without a published final, the existing conservative closed/unavailable-cycle
read remains `pending`, with responder counts and null powers/shares everywhere.
It never falls back to current DRep power. Open reads keep the existing live
contract. Cycle detail adds `snapshot` with the same published reference, or null;
open cycle details never advertise a final snapshot. Normal public cache headers
and private eligibility behavior are unchanged.

## Historical and withdrawal evidence

No trustworthy, complete close-time response/power dataset was established for
Intersect 2025 from the sources available here. The design research did not import
its own-tool results. The existing per-epoch stake tables do not establish that
proposal response set or prove exact close-time live power. 2025 remains pending;
this MR provides no current-power backfill or fabricated final shares. A later
historical source would need its own reviewed provenance/import workflow.

The published GovTool schema and routes were re-read at
`9a6bdce4308a1af09cc1b6618dc3b171bad35cf7`: the vote schema has no state/history;
delete has an owner middleware and no custom controller override in the route.
The source evidence supports removal, not a local tombstone. It does not prove
Intersect's deployed PUT/DELETE behavior. No deployed mutation or external contact
was attempted. Darlington's existing report and #390 remain the release gate for
that check. Retained-withdrawn and deleted-source fixtures cover both branches.

## Migration and rollback

Apply `1796217000000-BudgetCycleSnapshots` through the normal backend migration
workflow after funding-cycle/indexer migrations, before starting the new worker.
No new environment variable, secret or enable-final-results switch is introduced.
The CI budget database variable enables the real PostgreSQL capture tests.

Stop the snapshot worker and roll application code back before migration down.
Down removes only the owned trigger, functions and four tables; it discards captured
finals. Preserve legitimate close evidence under the release's backup policy before
any approved destructive rollback. Do not call down/up a recovery strategy: it
cannot recreate a real historical close. No remote database was touched here.

## Verification

Node 26.13.1, pnpm 12.21.0, disposable PostgreSQL 17 and local Redis. Package suites
run with three workers; whole-app tests use one because their migration startup
shares one disposable database. Use a separate disposable database for
`ACTION_VOTES_TEST_DATABASE_URL`: that existing queue test drops its database.
The whole-app test database also must be fresh between complete reruns because
existing teardown can leave SQL functions after removing migration tables.
Provide the required local-only session encryption/signing and HTTPS PDF fixture
configuration; no real service credentials are required.

The MR records final commands, counts and commit traceability. Tests cover exact
arithmetic, all local powers, multiple polls, pending/live/final reads, immutable
upstream-independent reads, concurrency/idempotence, all-or-none publication,
withdrawn/absent rows, unknown power, non-poll groups, migration down/up and rollback.
No test was disabled. Remote CI is not checked or monitored. A separate existing
browser-runner timing-inventory failure was reproduced on untouched `46ce5d92`:
`Notes/deleteNote.cy.ts` is active but has no timing entry. No timing was invented.
