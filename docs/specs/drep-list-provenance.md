# DRep list provenance (#289)

Target `release/2.0.0`. Backend/indexer only; no stale UI, account caches,
query redesign, indexer schedule changes or remote deployments.

- R1: `GET /dreps` adds nullable `updatedAt` (ISO 8601 successful DRep sync
  completion), `epoch` (oldest stored DRep voting-power snapshot) and
  `chainEpoch` (provider epoch, never a mainnet clock estimate).
- R2: Governance sync records `sync_state.key = 'dreps:last-success'` only
  after every requested phase succeeds, for runs including DReps. Record even
  if rows did not change. Deferred/failed/other-phase runs cannot advance it.
  The marker is written inside the batch transaction, not a new migration.
- R3: Directory and metrics use one process-local, DataSource-keyed helper
  with a 60-second cache and concurrent-load coalescing. One aggregate, not a
  second full-row fetch, derives the global snapshot epoch independent of
  search/page. Unknown/malformed provenance stays null; failed loads retry.
  Chain-epoch requests also coalesce; unavailable/invalid provider epochs remain
  null and retry after a 60-second cooldown. Timeline estimates stay internal.
  No user/account values enter the cache. Metrics changes its `updatedAt`
  from stake-row time to the successful DRep sync marker; `epoch` is global
  for both responses, conservatively null if any DRep has no snapshot.
- R4: Each DRep adds `metadataStatus`: `none` without an anchor, `loaded` for
  parsed object metadata (including a body without a name), `unavailable`
  for an anchor without parsed object content or with a provider error.
  Automatic voting options always report `none`.
- R5: Persist the provider's anchor even when `json_metadata` is null or bad.
  Blockfrost's metadata response carries URL/hash separately from its content
  and error. A metadata 404 after a successful DRep-info read is authoritative
  no-anchor and clears old metadata. A missing DRep detail preserves prior
  data; provider deferrals abort/resume rather than pretending success.
- R6: Tests cover fresh/stale/unknown provenance, metadata states, public
  adapter forwarding, shared metrics/list provenance, cache expiry/retry,
  completed versus partial sync and quiet runs.

Clients apply >24 hours or >=2 epochs behind as stale; no derived `isStale`
field is added. Null means unknown, never zero. Existing snapshot timestamps
remain available internally but cannot establish a successful indexer run.

## Rollout

No migration, settings or secrets. Until the first successful DRep-inclusive
sync after deployment, `updatedAt` is null. The usual operator-controlled
Preview/production deployment is shared release work. Smoke-check both public
endpoints, metadata failure/empty-name cases and unknown provenance. On Preview,
an operator may pause the sync and verify `updatedAt` stops moving; never pause
production or the sync as part of local development. Server renderers can use
these public JSON fields without a browser-only request; the renderer is #296.
