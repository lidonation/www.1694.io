# DRep timeline API (#321)

Started 2026-11-28T18:41:15Z. Target release/2.0.0.

## Provenance

Ticket #321 and its notes, linked issues #241/#242/#262/#289/#319/#329/#330/#337/#338/#355/#394, related #393/#322; current specs 07 sections 4 and 16, 06 automatic options, site-wide activity contract, request-validation guide; AGENTS, CLAUDE, CONTRIBUTING, README, CI and existing governance/activity tests. The historical .claude constitution/template are absent. Ticket/current CONTRIBUTING override the stale GitHub clone instruction in README. No adjacent project guidance applies to this disposable checkout.

## Requirements and locked contract

- R1: Whole-epoch loads in either direction until >= minItems raw events or record end; default 20, cap 100. A bundle counts its members, not one display row.
- R2: Epoch cursors, strict 400 on malformed/future epochs, no timestamp fallback. Accept existing `<epoch>_older|newer` cursors for compatibility; emit epoch-only cursors. Explicit direction controls traversal. Clamp pre-record anchors. Return firstEpoch/lastEpoch in response order, registrationEpoch, recordStartEpoch, and stop nextCursor there.
- R3: Reader-visible hasActivity and filtered matchingEventCount for the entire record, explicit emptyEpochs and daily delegation bundles with exact decimal-string lovelace totals. Empty epochs remain in epochs for compatibility.
- R4: Explicit chain/site origin, nullable transaction hash, action reference/status and chain rationale URL/hash, never rationale body. Reuse site-wide activity reference types and query sources.
- R5: Optional validated session only; public/everyone, current delegator/delegators, owner/myself. Query reader keys never grant access. Deleted/draft/unknown visibility excluded. Shared visibility function and restricted note preview (plain first lines, bounded to 280 characters), never content. Private/no-store responses.
- R6: Nullable updatedAt/epoch/chainEpoch from stored sync markers, never request time presented as freshness.
- R7: Unfiltered, reader-independent database aggregates: votes by choice, six epochs including zeros/current, rationale count, joined/left addresses and exact net stake. Automatic options omit vote figures.
- R8: Delegation from/to references distinguish known none from unknown, retain DRep ID/name, never substitute current stake for unknown historical stake.
- R9: Per-delegator boundary stake changes require both >=1% and >=1000 ada, named constants, and count as events and in daily bundles.
- R10: Automatic options emit delegation history only, record starts at earliest known join, no registration/vote/note/profile entries.
- R11: Frontend sends no reader identity, includes session generation in query isolation, clears visible entries synchronously on identity change and rejects obsolete results.

## Slices

1. Contract and parser/page selection tests.
2. Canonical SQL sources, visibility, summaries and endpoint integration.
3. Session-safe frontend request/cache integration.
4. PostgreSQL/HTTP regression tests, full package checks and inline adversarial review.

## Decisions / blockers

Question window defaults: feature branch above; API and necessary session integration only, no Timeline redesign. Literal Details (minimum twenty while preserving whole epochs) takes precedence over the shorthand “up to twenty”. Cursor stability is for unchanged source/filter/reader; live backfills and visibility changes may alter counts. Future anchors return 400 rather than silently relocating. Unknown registration remains null and falls back to earliest known event, never epoch zero or sync creation time.

R9 blocked: existing drep_epoch_stake is per DRep, not per stake address. drep_delegators holds current balances only. Neither can reconstruct stake changes at historical boundaries. No current balance is represented as historical evidence. Complete historical metadata updates/profile claims likewise require dated events; unrecorded events are not invented from today's profile.

Remote CI not checked; no merge/deploy/manual CI authorized. Time not logged: ticket explicitly corrects existing pagination, cursor and visibility faults (skill's fix rule).

## Integration and verification

The target advanced from f1d3c1ef to 9e88e358 during development. Rebased before
publication; retained #306 profile states and its equivalent directory harness fix,
and batch-enriched the new timeline entries through #320's loadGovernanceTallies.
The unchanged strong all-consumers-agree test now supplies canonical timeline SQL
fixtures; PostgreSQL/HTTP coverage checks the same shared count enrichment.

The optional session follows #288's HttpOnly cookie, not the ticket's obsolete
Bearer-header wording. No reader identifier is sent. useInfiniteQuery owns page
state, with auth state/account/session generation in the key, AbortSignal transport,
zero inactive-cache retention and an obsolete-generation result check. Signed-out
rendering withholds restricted note entries while cookie logout finishes. Newer
paging is based on the newest loaded page, not an older page's reverse cursor.

The query has record-wide aggregate counts but only returns entry payloads for the
selected epoch range. NOT MATERIALIZED source CTEs keep entry construction out of
the count path. Vote aliases are deduplicated before excluding unknown block times,
so an old timed vote cannot replace a newer vote with missing time. Missing vote
times are explicitly counted. Summary counts do include all recorded votes, even
unplaced ones, and are independent of filter, page and reader.

Freshness remains a source blocker: the shared database has vote and DRep sync
markers but no complete timeline success marker spanning the ledger event source,
notes and profile events. updatedAt and epoch are null with
freshnessReason=timeline_sync_marker_unavailable; chainEpoch is a validated provider
tip. A vote-only marker must not pretend the whole timeline is current.

R4 history remains partial: stored metadata_update/profile_claim events are typed
and labelled, but the present writers do not establish complete dated history for
those kinds. Automatic-option joins/leaves are served from stored delegation events;
real-network ingestion completeness still needs verification. The fixture tests do
not prove production history exists. R9 is still blocked on per-address snapshots.

Full backend E2E baseline: app.e2e-spec.ts fails TypeORM raw-TypeScript enum loading,
tries unavailable Redis and times out; drep-claim.e2e-spec.ts is entirely commented
out and contains no suite. Both reproduce on untouched f1d3c1ef. No test was skipped,
weakened or removed for those failures. Existing queue skips are inherited.

GitNexus impact is low for the resolved timeline/controller/hook paths. Its remote
change detector sees its own indexed checkout, not this isolated clone, and returns
zero changes; that is not evidence of local scope. Local diff/caller review covers
all changed paths. OCR 1.13.13 delegation rules are applied, including default-excluded
tests; no model or remote review job is launched.

Manual rollout gates, untouched: app-preview and production under their existing
rules; actual Preview wallet/session/cookie switching, restricted-note checks on
older pages, canonical #319 backfill and the missing history/freshness sources.
No CI watch, merge, deployment, issue comment, status change or time entry is made.
The MR remains Draft until source and full-stack acceptance blockers are closed.

Final rebased local checks on Node 26.13.1 / pnpm 12.21.0: backend 760 unit tests
(including PostgreSQL suites), frontend 1416 tests, queue 125 tests with 3 inherited
skips; 23 isolated PostgreSQL/HTTP tests (12 activity and 11 timeline). All package
format/lint/type/build checks pass. Lint has inherited warnings: backend 1073,
frontend 164, queue 626; new timeline production/test files have no warnings.
Frontend production build completed all 106 static pages and route/tracing output;
the first combined command's timeout did not stop its child, whose completion was
separately confirmed. No build is left running.

The directory harness fault reproduced on f1d3c1ef was repaired independently in
#306 while this branch was running. Rebase retained the target's repair verbatim;
it is not part of this MR's final diff. No unrelated directory assertion changed.

## Review fixes (MR !665)

- The optional session guard treats a stale, revoked or forged session cookie as
  an anonymous reader. JwtStrategy throws for a removed signature, which had
  turned the public timeline into a 401.
- The shared constants and summary contract live in the dependency-free
  `backend/src/common/drep-timeline.contract.ts`, which `frontend/Dockerfile` and
  `docker-compose.yaml` provide alongside `activity.types.ts`. A frontend test
  fails when production code imports a backend file the image does not copy.
- Legacy card aliases stay additive: events keep `tx_hash` next to `txHash`, votes
  keep `govActionHash` (the proposal anchor hash). The vote card links and copies
  `proposal.txHash`, because the canonical vote `txHash` is the vote transaction.
- The prior-delegation lookup runs only for a delegation with no recorded
  previous target and matches the indexed `stake_address` column. Legacy rows
  that carry the address only in `metadata` are no longer prior candidates, so
  such a join reports `from: unknown` rather than scanning the whole table per
  event (35 s for 119 events on 300k synthetic rows before; 0.3 s for 6,000 after).
- Unknown filter chips from stale URLs are dropped client-side instead of
  failing the page with a 400; vote figures never list negative epochs.

## Chain-repair safeguards (#445)

[Repair audit and rollback runbook](445-timeline-chain-repair.md) records the
source blockers and implemented protections: snapshot observations are not dated
Timeline certificates; failed watcher work remains pending; vote replay repairs
residual unplaced rows without inventing dates. None of these protections proves
first-registration coverage. Both-network source replay, canonical transition
reconstruction and identity reconciliation remain blocked; the existing unknown
completeness/update-time contract must remain until #447 has genuine evidence.

## Site-event producer follow-up (#446)

The [durable site-event implementation](446-site-event-history.md) replaces
fixture/undated ledger claims with a separate site ledger populated atomically by
both production claim writers. Historical events require reviewed dated evidence;
legacy `profile_claim` ledger rows are not implicitly trusted. See the
[recovery inventory and runbook](446-site-event-recovery.md). Both-network
historical completeness remains blocked; this does not supply #447's aggregate
coverage or freshness sign-off.
