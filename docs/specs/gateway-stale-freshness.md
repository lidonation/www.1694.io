# Stale gateway answers

Source: production after the 2.0.0 release. Mainnet db-sync is catching up, so
the Cardano gateway refused every read with `503 reader_stale` and every page
that needs chain data failed. Infrastructure MR !586 changes the gateway
contract (OpenAPI `0.3.0-draft`): reads are never refused for staleness, and
every db-sync answer reports `freshness: "current"` (tip block at most 15
minutes old) or `"stale"`. Consumers decide what a stale answer means.

1694.io shows what the gateway has and tells people it may be behind.

- R1: `hasGatewayProvenance` in `backend` and `queue-backend` accepts a native
  db-sync answer with `freshness: "stale"`, as it already does for compat
  answers. Every other provenance rule is unchanged: network, tip fields,
  history and upstream `unknown` provenance.
- R2: The DRep directory figures capture (which supplies the home and DRep
  directory metrics; analytics frames build their own) requires `freshness`
  (`current` or `stale`) and reports `gatewayStale: true` when the gateway
  says `stale`. A current capture reports `gatewayStale: false`.
- R3: `isMetricsStale` is true when `gatewayStale` is true, in addition to its
  existing age and epoch-lag rules.
- R4: When stale, `MetricsSource` renders the whole source line (source label,
  network and stale badge) on an opaque warning bar using the status-warning
  tokens, so the warning reads at a glance. The current line is unchanged.
- R5: Authority and key-trust decisions still need a current tip, because a
  stale one can miss a resignation, a hot-key rotation or a new note-key
  version. The committee in force for sign-in and seat checks
  (`committeeInForce`) is unavailable for an open epoch read at a stale tip;
  an epoch the tip has passed is final and still answers. Committee team
  resolution and note-key announcement builds answer 503 on a stale tip.
  Tallies and pages keep showing the stale committee.

Chain data is still never synced into the app database, except the
[treasury contract tables](864-treasury-tracking.md#storing-chain-data). Pages without a
freshness label keep their current behaviour; they now load instead of failing.

## Test cases

- Backend and queue provenance: a native answer with `freshness: "stale"` is
  accepted; `freshness` other than `current`/`stale` on a native answer, and
  `unknown` provenance on a native answer, are still rejected.
- Backend governance reads that rejected a stale native answer (indexed vote
  provenance, search, votes page) now return it.
- Standalone DRep figures map `freshness: "stale"` to `gatewayStale: true` and
  `"current"` to `false`, and reject a capture without `freshness`.
- `isMetricsStale` is true for an otherwise fresh payload with
  `gatewayStale: true`.
- The frontend metrics response keeps `gatewayStale`.
- `committeeInForce` is null for an open epoch at a stale tip and answers for
  a closed one; committee team resolution and note-key builds fail closed on
  a stale tip, including the note-key not-found path.
- `MetricsSource` with `stale` renders a warning bar (`data-stale`, warning
  background token) containing the source label and stale badge; without
  `stale` it renders no bar.
