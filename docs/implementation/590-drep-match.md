# DRep match API (#590)

`GET /dreps?sort=match&order=desc` requests personalized ranking; `order=asc` reverses only the scored ratio. `includeMatch=true` adds scores with any ordinary directory sort. These requests are private and non-cacheable even when they fall back to the public list. Server-rendered callers should continue to use the ordinary request without forwarding a governance cookie.

A revalidated delegator session with at least one counted action signal gets `match: { matchedActions, sharedActions, percentage }` per DRep; automatic options get `match: null`. Below five shared actions, only the percentage is null. An ineligible viewer gets no `match` field; `sort=match` falls back to default voting power descending. The API sorts exact ratios before slicing, then breaks ties by shared action count descending and DRep ID ascending. Unscored entries and automatic options come last in both directions. The directory uses the gateway's counted DRep vote, which excludes superseded, invalid and otherwise non-counting votes. A read failure returns 503 rather than silently ranking incomplete data. All vote pages across all signalled actions must share one block height and slot, at or beyond the verified signal cursor; a moving or lagging gateway snapshot also returns 503.

## Release gate

The shared #585 signal adapter still uses the retired local CIP-179 read model for fixture verification. Missing, stale or noncanonical state returns 503. Do not restore the retired writer. The gateway's CIP-179 responses route is scoped to one survey; a supported viewer-scoped signal read must replace this temporary adapter. The live metadata backfill is tracked in [lidonation#920](https://gitlab.2lovelaces.io/lidonation/lidonation/-/work_items/920).

Before release, verify with an eligible Preview wallet: a recorded abstention, a re-vote, a DRep below five, both sort directions across page boundaries, loss of eligibility, and signed-out and ordinary SSR requests with no match data. Confirm vote eligibility semantics against the gateway feed and measure response latency on a wallet with many signals. The UI consumers are separate (#591 and #592).
