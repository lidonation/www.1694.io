# Site-wide recent activity API (#262)

Source: [work item 262](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/262), Home in UI spec 03 section 5, and Pulse design work item 273. The historical `.claude/docs` constitution and template referenced by CLAUDE.md are absent; current release specs govern.

## Requirements

- R1: One public read-only feed of DRep votes, public notes and incoming delegations, newest first; payloads carry DRep ID/name (null if unavailable), appropriate action/note/delegation fields, timestamp and epoch where applicable.
- R2: Reuse timeline query construction. Never emit non-DRep votes, non-public or deleted notes, duplicate notes from multiple signatures, or full note content.
- R3: Optional minimum ada applies only to delegations, inclusively; absent means all. Home floor is one named 500 constant, separate from profile stake-change thresholds. Amounts are decimal strings; missing historical amount stays unknown, not current stake.
- R4: Versioned opaque per-item cursors preserve PostgreSQL microseconds and a deterministic kind/ID tiebreak. Older/newer keyset pages are adjacent, returned newest first. `at` includes its anchor; a well-formed missing anchor relocates to the nearest later item and flags it. No later item means an empty relocated response. Malformed or incompatible cursors return 400.
- R5: Default limit 7, cap 100; invalid input is 400 through Zod. First pages cache for 15 seconds, independently by normalized limit/minimum/group mode, bounded to 64 entries. Anchor, cursor and head requests bypass this cache.
- R6: `GET misc/activity/head?cursor=…` returns bounded newer items and their full count; no change means empty/zero. Polling is the live transport (no SSE/websocket).
- R7: `groupSmallDelegations=true` opts into server grouping below the Home floor, one group per UTC day across DReps. Default is raw events, including every delegation. A group's position is its earliest member and its identity is the UTC day; later members update the summary without moving the anchor. Head returns changed existing groups separately in `updatedGroups`, excluded from its new-row count. `headCursor` tracks the latest underlying event, not the group position. A group can be anchored with its normal item cursor. Groups never span day boundaries.
- R8 (#449): Vote items add optional `action.status` and optional nullable `rationale: { url, hash }`, never a rationale body. Status precedence matches the DRep Timeline: enacted, ratified, expired, dropped, voting_open when the expiration epoch is at least the known chain epoch, otherwise unknown. Missing rationale is null; a missing hash remains null. Notes add optional `preview`, sharing the Timeline's tag-stripped first 280 PostgreSQL characters. The full `content` field is never returned. A short note's preview can equal its text; this is the same bounded excerpt contract, not a full-body response.
- R9 (#449): Pages add optional nullable `chainEpoch`, using a validated provider epoch cached for 60 seconds. It is not an activity date, a vote-sync epoch, or a freshness guarantee for the entire feed. Provider failure or an invalid tip returns null without losing the feed. The existing first-page cache can retain a page for another 15 seconds. Older payloads omitting any new field remain valid.
- R9a (gateway slice): Home and Pulse share the same feed and head reads. On Preview with `GOVERNANCE_TIP_GATEWAY=true`, use the verified native governance tip for `chainEpoch` and open/expired action status. Do not substitute a stake snapshot epoch, the vote sync marker, wall-clock time or a compatibility provider. If the native tip fails or reports another network, return null, keep the indexed feed available, and wait one minute before the next feed-triggered attempt. Other environments keep the compatibility path. Pulse figures still use the configured epoch clock, and row sources, grouping, cursors, and note visibility do not change.

- R9b (#631): Votes come from the gateway's `activity/events` route as raw chain events, one item per vote cast, and their whole-epoch counts from `activity/epochs/{epoch}`. Notes and delegations stay in the app database. See [631](../implementation/631-activity-gateway-routes.md).

## Pulse extension (#548)

- R10: Both feed routes accept optional `category=va,d,n` (any nonempty combination; votes, delegations, notes), `type` (one canonical `GOVERNANCE_ACTION_TYPES` value), `drep` and `action` (canonical stored IDs). Unknown kind/type, repeated scalar parameters or malformed values return 400. An absent filter does not narrow. Type/action intersect the kind selection and permit votes only; DRep applies to votes, the canonical signer of a public note and incoming delegations. A DRep-filtered group includes only that DRep's members. The UI's lenient treatment of unknown URL state remains the frontend's responsibility.
- R11: Cursors and the first-page cache use the normalized filter scope. Category order/repetition is immaterial; explicitly selecting all three equals absence. Unfiltered cursors retain their original scope. Filtered scopes use a SHA-256 digest so long IDs stay within cursor bounds; this is view binding, not authentication. Anchors/head/member cursors are not interchangeable.
- R12: Optional `epochs: [{ epoch, start, end, count }]` accompanies page/head responses for the distinct epochs in `items` or `updatedGroups`, newest first. If the gateway cannot provide whole-epoch counts, omit `epochs` and still return the fetched events and cursors. Do not substitute zero or the loaded item count. Dates are UTC ISO instants, start inclusive/end exclusive, using the existing configured epoch anchor and five-day duration. Count is the **whole epoch's feed rows**, not the loaded rows, with all filters and grouping applied; a day group counts once in its earliest member's epoch. Empty responses have an empty array. Current/future epochs are recounted on uncached requests, including head-only group updates. Closed-epoch summaries cache for 60 seconds with a 256-entry bound, scoped to the filters; backfill can therefore take 60 seconds plus the first-page cache's existing 15 seconds to appear. No ingestion-time backfill notification is promised.
- R13: Notes derive their epoch from their creation time, as votes do. Delegations preserve the indexed epoch, falling back to event time if absent. Groups take the epoch of their earliest member, using the same microsecond/ID ordering as their stable position, including a UTC day that crosses an epoch boundary. Newly served items always have an epoch; the response schema still accepts legacy nulls.
- R14: Groups add optional `drepCount` (distinct DRep IDs); `amountAda` is the exact sum of their members, not an average or current stake. Their members are **not embedded**. `GET misc/activity/groups/:day` pages one UTC day's small incoming delegations, newest first, with optional `drep`, `minDelegationAda`, `limit` and exclusive `cursor`. The default limit is 7, capped at 100; it reads at most limit + 1 member rows. Response: `{ items: ActivityItem[], nextCursor: string | null }`. Each member includes its DRep ID/nullable name, stake address, exact ada, timestamp and epoch. The cursor is bound to the UTC day, DRep and minimum. Only known amounts strictly below 500 ADA qualify, after the inclusive minimum. A 206-member fixture would already exceed both feed limits if embedded; real busy days are unbounded. Paging keeps the feed response independent of day size and the opened list bounded.
- R15: Suggestions reuse `GET dreps?s=…&perPage=…` for case-insensitive name/ID/hex search. `GET proposals?query=…` already searched ID/transaction hash/type, but **not names**; it now also searches indexed metadata titles and returns a nullable trusted `title` with each canonical ID, still capped at 20. Both use their existing routes; no new suggestions API. Metadata errors/mismatches yield a null label and never match by title, as on the action reader. `%` and `_` in the query match literally. This is indexed metadata, not a network fetch. Consumers display an ID when the name/title is missing.

- R16 (#876): Kind `treasury_movement` is what a tracked treasury contract did in one transaction, with `treasury: { event, txHash, amounts, unknownTokens?, unavailable?, milestones?, sources }`. Its ID is `<event>:<transaction>`. `amounts` is null with a reason in `unavailable` when the figures cannot be shown, never zero. It is in the unfiltered feed only, on Mainnet only. The rules are in [Pulse](864-treasury-tracking.md#pulse). All of them, 633 on 27 December 2026, are read at most once a minute, and each query gets only their IDs and times. A failed read keeps the last good one.

### Read bounds

The page/head query retains its indexed source windows and the original plan budgets: fewer than 4,000 vote/event/note row visits at limit 7, scaled by limit/7 at 100. Type-filtered windows probe each matching action's `(proposal_id, block_time)` index instead of walking unrelated votes when a type is rare or absent. Tests cover each filter, their combination and absent IDs/types in raw/grouped first, older, newer and anchored requests at both limits (176 plans).

Epoch totals are one **additional batched query**, never one query per item or a count of the history-wide union. Vote/note counts read each requested epoch's timestamp interval; delegations read the epoch index (or the bounded time interval for a missing indexed epoch). Group attribution probes only the corresponding UTC days. A cold exact count costs the number of matching rows in those epochs, independently of page size; it is not claimed to fit the page-window row-visit cap on a dense epoch. Closed summaries avoid repeating that count for 60 seconds. Current epochs stay uncached except for the existing first-page cache; concurrent readers of the same view and epochs share one in-flight count. No-new-event head polls do not read summaries. This distinction is explicitly tested, not hidden in the page read budget.

## Contract

`GET misc/activity`: `limit`, `minDelegationAda` (nonnegative decimal, at most six places), `loadDirection=older|newer`, `cursor` (exclusive paging) or `at` (inclusive anchored opening), `groupSmallDelegations=true|false`.

`GET misc/activity/head`: same filters and limit, required `cursor` (a `headCursor`, or raw item cursor to start). Head always bypasses the first-page cache. Consumers replace matching IDs in `updatedGroups`. Head advances through at most `limit` underlying raw events per response. Keep polling the returned `headCursor` to drain a backlog, including responses that only update a group. `count` is the full number of new feed rows beyond the supplied watermark, not the number of raw group members.

Pages contain optional `chainEpoch`, `items`, `nextCursor` (oldest returned), `prevCursor` (newest returned), `relocated`, `count`, `updatedGroups`, `headCursor`. Boundary cursors are null when no rows remain in that direction. Head responses use only `headCursor` for continuation; their `nextCursor` and `prevCursor` are null. An empty `cursor=` opens the first page; head still requires a nonempty cursor. The cursor encodes filter/group scope to reject mixing views. Grouped head checks use raw-event watermarks and group change detection; anchor cursors and head watermarks are distinct tokens.

Every request reads a bounded slice of history. Head reads only events after its watermark. Other pages first probe each source through its index for the rows they need: the page, its anchor and one extra row on each side. A source's window never widens another source's window. Grouped pages also walk whole UTC days of small delegations, one index probe per day. Cost grows with `limit` and per-day delegation volume, not with total history. The newest-event watermark in `headCursor` comes from one index probe per source.

No UI, no watcher changes, no per-DRep privacy or stake-change redesign, no deployment or remote CI triggering. Backfilled events older than a watermark require reloading that period; polling reports event-time changes, not ingestion-time changes. Group identity stays the UTC date; historical backfill may change its earliest-member position, which uses the same missing-anchor relocation as withdrawn events.

## Operator indexes

Before enabling the endpoint on a populated database, an operator runs from the repository root:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/scripts/activity-indexes.sql
```

`DATABASE_URL` is the operator's existing application-database connection variable, not a new application setting. This script concurrently creates the three partial time indexes used by head polling, page windows and the newest-event watermark. It is idempotent. Do not use a transaction or `--single-transaction`. The application's existing TypeORM runner wraps all migrations in one transaction, which cannot build concurrent indexes safely; its policy is unchanged. If an interrupted build left an invalid index, inspect `pg_index.indisvalid`, drop that index concurrently, then rerun. Confirm all three are valid before rollout. Rollback, if needed:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/scripts/activity-indexes-down.sql
```

The same idempotent script now adds five indexes for #548: votes by DRep/time and action/time, delegations by DRep/time and epoch/time, and public notes by DRep/time. Eight activity indexes in total must be valid before rollout. Rollback removes all eight. Existing installs must rerun the script; no TypeORM migration or data backfill is required.

The endpoint does not write feed data or need schema-column changes. The compatibility freshness lookup reads the existing `sync_state` vote marker, but only its independently validated `chainEpoch` is exposed here; the native Preview path does not need that marker. Neither path represents a vote sync marker as feed freshness. No operator command was run against a remote database during implementation.

## Verification

Use Node 26.13.1 and pnpm 12.21.0. Backend unit, lint, types and build run with the package scripts. For PostgreSQL/HTTP coverage, set `ACTIVITY_TEST_DATABASE_URL` to a disposable PostgreSQL database and run from `backend/`:

```sh
pnpm exec vitest run --config test/vitest-e2e.config.mts test/activity.e2e-spec.ts --maxWorkers=1
```

Fixtures use TEMP tables on one pooled connection; no shared tables are truncated or changed. The old `test/app.e2e-spec.ts` and fully commented-out `test/drep-claim.e2e-spec.ts` have independent baseline failures, recorded in the implementation report.

For the limit 7 and 100 query plans, optionally set `ACTIVITY_PLAN_OUTPUT_DIR` to a writable local evidence directory when running the activity suite. This is a test-only output path, not application configuration. The suite writes 176 `EXPLAIN (ANALYZE, FORMAT JSON)` results: first, older, newer and anchored pages, raw and grouped, at both limits. It retains the original seven-row indexed-read budget and scales that budget by limit for the new 100-row coverage. No wall-clock assertion is used. See the [#449 implementation and plan record](../implementation/449-activity-timeline-fields.md).
