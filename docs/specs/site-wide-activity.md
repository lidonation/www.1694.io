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
- R8 (#449): Vote items add optional `action.status` and optional nullable `rationale: { url, hash }`, never a rationale body. Status precedence matches the DRep Timeline: enacted, ratified, dropped, expired, voting_open when the expiration epoch is at least the known chain epoch, otherwise unknown. Missing rationale is null; a missing hash remains null. Notes add optional `preview`, sharing the Timeline's tag-stripped first 280 PostgreSQL characters. The full `content` field is never returned. A short note's preview can equal its text; this is the same bounded excerpt contract, not a full-body response.
- R9 (#449): Pages add optional nullable `chainEpoch`, using the validated provider tip from the same shared freshness reader as the Timeline, cached there for 60 seconds. It is not an activity date, a vote-sync epoch, or a freshness guarantee for the entire feed. Provider failure or an invalid tip returns null without losing the feed. The existing first-page cache can retain a page for another 15 seconds. Older payloads omitting any new field remain valid.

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

The endpoint does not write feed data or need schema-column changes. The shared freshness lookup reads the existing `sync_state` vote marker but only its independently validated `chainEpoch` is exposed here; the marker is not represented as feed freshness. No operator command was run against a remote database during implementation.

## Verification

Use Node 26.13.1 and pnpm 12.21.0. Backend unit, lint, types and build run with the package scripts. For PostgreSQL/HTTP coverage, set `ACTIVITY_TEST_DATABASE_URL` to a disposable PostgreSQL database and run from `backend/`:

```sh
pnpm exec vitest run --config test/vitest-e2e.config.mts test/activity.e2e-spec.ts --maxWorkers=1
```

Fixtures use TEMP tables on one pooled connection; no shared tables are truncated or changed. The old `test/app.e2e-spec.ts` and fully commented-out `test/drep-claim.e2e-spec.ts` have independent baseline failures, recorded in the implementation report.

For the limit 7 and 100 query plans, optionally set `ACTIVITY_PLAN_OUTPUT_DIR` to a writable local evidence directory when running the activity suite. This is a test-only output path, not application configuration. The suite writes sixteen `EXPLAIN (ANALYZE, FORMAT JSON)` results: first, older, newer and anchored pages, raw and grouped, at both limits. It retains the original seven-row indexed-read budget and scales that budget by limit for the new 100-row coverage. No wall-clock assertion is used. See the [#449 implementation and plan record](../implementation/449-activity-timeline-fields.md).
