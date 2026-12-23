# Action sentiment (#649)

The tally and projection are pure functions. The tally takes a verified cut
of delegation, exact stake, and the newest valid Stakeholder choice per
canonical stake credential across the action's matching surveys. The pool
preview and the network index can use the same tally rules; the HTTP network
read must use a stored summary, not call the tally over wallet rows.

## Release gates

- The app's CIP-179 writer was retired. Put materialization alongside the
  maintained gateway/index rather than reintroducing a chain mirror in the
  app. The existing gateway response listing is not a stored action aggregate.
- Publish the action's aggregate atomically with the index cut. Recompute
  affected open cuts on response, delegation or stake changes; invalidate
  affected cuts after rollback. Keep the completed survey end-epoch cut and
  earlier trend points, each with its own stake and delegation. Do not copy
  today's membership into history or let missing inputs look like zero votes.
- Wire the read to the action and selected verified role. D13 means panel
  presence follows survey existence, not pool eligibility to submit its own
  response. Compare F3 only to the selected voter's on-chain vote. The tally
  takes note visibility, not plaintext. Serve only verified public notes in
  a separate notes read if needed by #650.
- Exercise the maintained source on Preview: multiple matching surveys and
  recasts, credential role/kind, pool movement, no-DRep wallets, closed
  snapshots, stale/rolled-back cuts and network versus DRep read latency.

See [spec 25 §7.5–7.6](../specs/ui-ux/25-ballot-registration-and-voter-roles.md#75-survey-answer-and-sentiment)
and the [gateway cutover](../specs/remove-chain-sync.md).

## App read and gateway contract

`GET /voting-center/actions/{tx_hash}#{index}/sentiment` is authenticated and
`no-store`. It returns `{ action, network, pool }`; `pool` is only requested for
an authenticated SPO's own pool. It is off unless
`ACTION_SENTIMENT_READ_ENABLED=true`. Preview CI and `chart/values.prod.yaml`
set it. The gateway must serve and continuously refresh the stored data below;
where it does not, the read answers 503 and the page says so.

The app reads the platform surveys for the action from the gateway: the
surveys the platform key owns whose content hash is the action's presentation
document ([gateway-action-surveys](../specs/gateway-action-surveys.md) R4).
Pins no longer exist. It sends those candidates sorted by transaction hash and
index, along with a SHA-256 digest of the UTF-8 JSON bytes. The gateway must resolve the action's verified CIP-179 links,
verify each app candidate against the same indexed view, and validate survey
compatibility, expiry, cancellations and choice mapping. Do not equate an
unavailable source with a verified absence. The app does not read the retired
`cip179_*` tables.

The required gateway read is `GET /api/v2/governance/proposals/{tx_hash}/{index}/sentiment`
with `assignments` (candidate JSON), `assignments_hash`, and optional `pool`.
It must return native current/verified provenance. Its `data` always echoes
`action` (canonical hex and index), `assignmentsHash`, and `poolId` (or null).
`state: no_survey` means the gateway verified that no compatible survey
exists. `state: available` includes `network` and `networkHistory`, plus
`pool` and `poolHistory` (`null` and `[]` without a requested pool). Totals
follow `NetworkSentimentTotals` and `PoolSentimentTotals`; history points
follow `SentimentEpochCounts` in strict ascending epoch order. The pool and
network totals must be from the same observation. No response rows or note
text cross this boundary.

The gateway must look up a precomputed cut for that assignment revision.
A missing publication, unverified history, expired live cut, or rolled-back
anchor is unavailable; the read must neither scan responses to rebuild it
nor fall back to another revision. Refresh is an independent index-time
operation, not part of this app read. After an available capture, the app
queries one newest vote from the existing credential-filtered `votes` route;
no counted vote means F3 is omitted. Gateway failures surface as 503.


## Public network-only read and partial cuts

`GET /voting-center/actions/{tx_hash}%23{index}/network-sentiment` returns
`{ action, network }`, without pool data or selected-vote comparisons. The
existing feature gate, no-store policy and gateway provenance checks apply.
Verified `no_survey` returns `network: null`; failures remain 503. Complete
`available` cuts retain their existing panel projection.

A gateway may explicitly publish `state: partial` with the same `action`,
`assignmentsHash` and `poolId: null` provenance envelope, `pool: null`,
`poolHistory: []`, and:

```json
{
  "network": {
    "epoch": 5,
    "counts": { "yes": 7, "no": 2, "abstain": 0 },
    "stakeLovelace": null
  },
  "networkHistory": [{ "epoch": 4, "counts": { "yes": 2, "no": 1, "abstain": 0 } }]
}
```

The public response is exactly
`{ action, network: { state: 'partial', epoch, counts, stakeLovelace, trend, notCounted? } }`.
`notCounted: { walletsWithoutDrep, votingBodyAnswers }` is present only when the
gateway supplies both optional figures, `otherRespondents` and
`votingBodyAnswers` ([spec](../specs/partial-sentiment-uncounted.md)).
Both aggregate triples are required but independently nullable: null is
unknown, never zero. Counts are nonnegative integers; stake values are canonical
nonnegative integer lovelace strings. Both can be null when only historical
cuts are verified. Empty partial captures and `no_survey` responses with
aggregate data fail with 503. No missing current values, denominators, confidence,
comparison flags or current trend points are inferred. `trend` contains only
the supplied verified `networkHistory` points (at most 64), strictly ascending
and strictly before the current epoch; it can be empty. Every history point
requires a complete count triple. Optional `delegators` and
`delegatedLovelace` denominators, when supplied, are validated and bound their
corresponding aggregate, but are never returned in a partial response.
Malformed triples, positive stake for a verified zero count, contradictory
denominators, mismatched provenance, future
cuts and pool data fail closed. Unknown fields are stripped; no votes, notes,
wallet rows or private fields are returned. The gateway must publish only
verified aggregates for the same assignment revision and valid indexed cut;
partial is not a fallback for an outage, expired/rolled-back cut or unverified
history. The authenticated sentiment route retains its full-cut-only contract.
