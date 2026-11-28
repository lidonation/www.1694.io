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
