# DRep Timeline from gateway events, with source-aware arrivals (#626)

Base and target: `release/2.0.0`. Supersedes the chain parts of
[321](321-timeline-api.md), [447](447-timeline-source-coverage.md) and
[448](448-independent-timeline-figures.md): the Timeline no longer reads
`proposal_votes`, `drep_timeline_event`, the stake-change tables,
`timeline_source_coverage` or `timeline_figures_revision`. Those tables have no
writer since chain sync was removed (`docs/specs/remove-chain-sync.md`), which is
why a DRep with cast votes showed an empty Timeline.

## Sources

| Source | Read from | Entries |
| --- | --- | --- |
| `chain` | Gateway `GET /api/v2/governance/dreps/{id}/timeline` | Registration, update (`metadata_update`), retirement, and the latest vote per action |
| `site` | App database | Profile claims (`drep_site_event`) and the notes the reader may see |

`GET /dreps/:voterId/activity` takes `sources=chain|site`. Without it the
response is both, merged, as before. Each source answers with its own epoch
window. `throughEpoch` asks for an exact window from the cursor to that epoch,
which the web app uses to fill epochs one source returned and the other did not.
The site-only window uses the configured epoch calendar and wall clock; its
`windowEpoch` is a paging bound, not a chain tip (`chainEpoch` is null).

### Chain adapter (`backend/src/governance/gateway-drep-timeline.ts`)

- Walks the DRep's whole record, 100 events a page, at most 50 pages. A longer
  record is a `503`, never a shortened one.
- Each row is validated. Votes need a decodable CIP-129 action ID and a choice;
  certificates carry neither.
- A `409` (the live cursor's anchor block left the indexed chain) restarts the
  walk once from the first page. A second rollback, a repeated cursor, a short
  page with a continuation or a repeated vote row is a `503`.
- A ledger `404` is an empty record, stamped with the tip that answered.
- Wrong network or unverified provenance is rejected by `readGatewayGovernance`.
- Concurrent readers share one walk. The answer is held for 60 s and a failure
  for 5 s. Nothing is written to Postgres or Redis.
- Identity: `chain-vote-<tx>-<gov_action…>` and `chain-<kind>-<tx>`, numbered
  only when one transaction repeats a certificate kind. Identities survive
  re-reads and repaging.
- Freshness is the oldest tip any page was read at (`epoch`, `slot`,
  `updated_at`). `figuresRevision` is that slot, so the figures hook re-reads
  when the list was read later.

Vote titles, types and lifecycle come from `GatewayActions` (cached action list
and anchors). If those cannot be read, the vote keeps its ID and the existing
"Details missing" warning applies. Tallies attach as before.

### Delegations

The gateway's DRep route has no delegation certificates. The broader
`activity/events` route reports `history: unverified`, and native reads require
verified history, so it is not used. #625 reached the same conclusion for
delegation movements. Delegation changes are reported as
`completeness.delegations: { state: 'unavailable' }` and figures
`delegationChanges: null`, never as zero. Automatic voting options therefore
read no chain events.

### Coverage

The DRep route is not a history attestation. `coverage.state` stays `unknown`,
with `fromEpoch` set to the registration epoch. Completeness is never claimed.

## Figures (`backend/src/governance/timeline-figures.ts`)

Vote figures read `drep-voting-record/{id}`, the source of the Votes tab, once
for each choice (`vote=yes|no|abstain`) with all pages. Total, choices, rationale
count and the six-epoch series are counted from those rows, so they reconcile
with both the Votes tab and the Timeline's latest-vote entries. If the record
changes while it is read, the read is a `503` and is retried. Answers are held
for 60 s per network, DRep and epoch.

## Web app

`useGetDRepTimelineQuery` requests both sources for every page at once and
publishes each as it arrives (`src/lib/timelineSources.ts` merges them).
The latest view starts those requests in the browser without waiting for a
merged server seed; shared cursor links retain their anonymous server seed:


- Entries sit in chronological epoch slots and are deduplicated by ID.
- When the windows differ, the shorter source fills to the other with
  `throughEpoch`. The next page asks only the sources with more, plus any that
  failed. If filling a gap fails, the source is marked incomplete but its
  already loaded entries stay visible.
- An epoch is shown empty only when every source answered. While a source is
  pending or has failed, counts and "no activity" are unknown, not zero.
- If one source fails, the other stays and an alert offers Try again
  (`query.refetch()`). If both fail, the list error is shown.

Motion (`useTimelineArrivals`, `timeline.css`):

- Entries that land after a view first shows entries move into place: chain
  entries from the right, 1694.io entries from the left, in 240 ms.
- The first entries, refetches, retries and filter changes do not animate.
- Motion runs only under `prefers-reduced-motion: no-preference`; the static
  view is the default.
- DOM order is reading order and focus is untouched. `useArrivalAnchor` keeps
  the entry the reader is looking at in place when entries land above it,
  because the page opts out of browser scroll anchoring.

## Verification

- Backend: `src/governance/gateway-drep-timeline.spec.ts` (paging, rollback,
  malformed and wrong-network rows, read bound, hold), `drep-timeline.spec.ts`,
  `timeline-gateway-tip.spec.ts`, `timeline-independent.spec.ts`, and the
  Postgres suites `test/drep-timeline.e2e-spec.ts` (HTTP: placement, latest
  votes, figures against the voting record, per-source windows, both paging
  directions, multi-page rollback, failures, unknown DRep, note audiences,
  deleted notes, automatic options) and `test/timeline-performance.e2e-spec.ts`
  (one walk for eight concurrent readers of 1,338 votes and 500 notes; two
  database statements per list; no database statement for figures).
- Frontend: `src/tests/lib/timelineSources.test.ts`,
  `src/tests/hooks/timelineSourceArrivals.test.tsx`,
  `src/tests/components/TimelineArrivals.test.tsx`, plus the existing Timeline
  hook and component suites.
- Live Preview acceptance needs a deploy and the gateway project token. See
  the merge request's Verification checklist.
