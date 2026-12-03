# Pulse current-epoch figures (#554)

## Contract

`GET /misc/activity/figures` takes no filters. Unknown query keys have no effect.
The identical `figures` block accompanies every successful
`GET /misc/activity/head` response, independently of its filters or cursor.
The ordinary feed's parameters and response remain compatible.

```json
{
  "epoch": 650,
  "sourceUpdatedAt": "2026-11-25T12:00:00.000Z",
  "votes": { "total": 12, "yes": 8, "no": 2, "abstain": 2 },
  "delegations": { "count": 20, "dreps": 2, "lovelace": "9007206254741012" },
  "notes": { "count": 4, "dreps": 4 }
}
```

- Votes: DRep votes only, latest stored choice per `(voter, proposal_id)` in the
  epoch, ordered by block time and then ID. A DRep voting on two actions counts
  twice. The current storage has a unique action/voter constraint and upserts
  revisions; the aggregate also defensively deduplicates legacy revisions. The
  feed itself lists stored rows, without this additional deduplication.
- Delegations: the feed's incoming `delegation` events with a non-null DRep,
  counted individually, including all sub-500-ada entries. Undelegations and
  DRep-less events are excluded. Explicit event epochs take precedence; missing
  epochs use the configured timestamp interval, as on the feed. `dreps` counts
  distinct recipient IDs. Lovelace is summed with PostgreSQL numeric arithmetic
  and returned as a decimal string, never a JavaScript number. Missing/invalid
  amounts contribute no known stake but their entries still count, matching the
  feed's null-amount behavior. This is recorded newly delegated stake, not a
  current voting-power balance.
- Notes: public (`everyone`), undeleted notes in the epoch, with a resolvable
  canonical DRep identity. The same signature selection as the feed prevents
  duplicate signatures from multiplying notes. Authors are distinct canonical
  voter IDs, including the legacy bech32 fallback, not signature IDs.
- Freshness: the newest event counted, never query time or vote-sync completion.
  No events means `sourceUpdatedAt: null` and zero counts (`lovelace: "0"`).

## Epoch and cache decisions

The epoch clock uses the existing `CARDANO_EPOCH_ANCHOR_MS` and five-day epoch
length, rather than a potentially stale chain-provider tip or the latest event.
This preserves immediate rollover when the source is behind. Preview operators
must keep the existing network-specific anchor correct. `chainEpoch` retains
its existing independently validated provider meaning; figures do not change it.

Figures use the first-page 15-second TTL, share one in-flight read across filters,
and expire no later than the next epoch boundary. First-page loads warm that
same snapshot, and their caches expire with it. A figures failure does not make
first paint of the feed fail. At a refresh failure, retain only the last successful
same-epoch figures and their original source time; without such a snapshot, fail
rather than manufacture a fresh-looking zero. Never reuse an old epoch's figures
in a new one. Returned objects are copied so callers cannot mutate the cache.
A request begun just before a boundary may complete with its original epoch but
cannot overwrite the new epoch's snapshot.

These are coordinated TTL caches, not a transaction spanning independent HTTP
requests. Polling still reads live feed arrivals on every request; cards can lag
within the existing first-page TTL. The standalone route and head reuse the same
cached figures for that interval. No additional browser request is needed per poll.

## Read budget and rollout

One additional aggregate query on a cold figures snapshot, zero on a cache hit.
Votes and notes read only the current epoch's half-open timestamp interval.
Delegations read the explicit epoch index or the same interval for null epochs.
There is no history-wide event union or one-query-per-DRep loop. The feed's page
window and head read budgets are unchanged. Exact totals necessarily read all
matching current-epoch events; they do not claim a constant row cap for arbitrarily
busy epochs. Closed historical epochs are never scanned for figures.

Reuse the eight existing operator indexes in
[`backend/scripts/activity-indexes.sql`](../../backend/scripts/activity-indexes.sql),
already required by [#548's contract](site-wide-activity.md#operator-indexes).
No new migration, index, runtime variable, data backfill or worker job is needed.
Shared release deploy jobs stay manual; smoke-check the figures route and a
filtered head response after deployment. Cards are [#555](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/555),
not part of this backend change. Remote CI is not manually triggered or watched.

## Verification

Use the pinned Node/pnpm versions from the root README. From `backend`, set
`ACTIVITY_TEST_DATABASE_URL` to a disposable local PostgreSQL database and run:

```sh
pnpm exec vitest run --config test/vitest-e2e.config.mts test/activity.e2e-spec.ts test/activity-figures.e2e-spec.ts --maxWorkers=2
pnpm test src/activity --maxWorkers=6
pnpm typecheck
pnpm lint
pnpm build:prod
```

Fixtures are connection-local TEMP tables, never deployed data. Local verification
used PostgreSQL 17 with JIT disabled to avoid repeated compilation of plan fixtures;
no deployed database setting was changed. The figures
acceptance suite checks the 12-vote/20-delegation/4-note fixture, exact large
amounts, privacy, distinct identities, revisions, filters, source lag, cache
coalescing/expiry/mutation, transient failures and epoch rollover. Its
`EXPLAIN ANALYZE` fixture adds 20,000 historical rows to each source; indexed
current-epoch scans visit fewer than 100 source rows for that fixed fixture.
The existing 176 page-plan assertions retain their original bounds. A separate
unit test covers an old in-flight read completing after a new epoch's read.
