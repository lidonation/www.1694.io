# Activity feed and figures from the gateway activity routes (#631)

Base and target: `release/2.0.0`. Source: [work item 631](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/631),
which depends on the gateway contract from
[infrastructure #89](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/work_items/89).

The backend no longer keeps the whole DRep vote log in memory. `GatewayVotes.drepVotes`,
`refreshLog`, `readLogPage` and the boot warm-up are gone, and so are the
`votes:drep:v3:*` Redis pages. The full-log walk of `votes?voter_role=drep`
(the one that timed out in infrastructure #90) no longer happens. Every remaining
`votes` read names a proposal or a voter.

## Sources

| Part | Read from |
| --- | --- |
| Feed votes (`/misc/activity`, `/head`) | Gateway `GET /api/v2/governance/activity/events?category=vote` |
| Whole-epoch vote counts (`epochs[]`) | Gateway `GET /api/v2/governance/activity/epochs/{epoch}?category=vote`, same filters |
| Figures `votes.total` | One `activity/epochs/{epoch}` read, unfiltered |
| Notes, delegations, groups, figures `delegations`/`notes` | App database, unchanged |

`GatewayActivity` (`backend/src/governance/gateway-activity.ts`) reads both
routes. Feed filters map to the route's parameters: `drep` (bech32 CIP-105,
CIP-129, `drep_script`, an automatic DRep, or a 28-byte key hash sent as
CIP-105), `action` (any form `resolveActionId` accepts, sent as CIP-129), and
`type`. A DRep or action that no ledger ID can name matches no vote, without
a gateway read.

## Feed window (`backend/src/activity/activity-votes.ts`)

`readVoteWindow` reads the votes one page query can use: `older` votes before
the position and `newer` after it, plus the newest vote for `headCursor`. The
same keyset SQL then merges them with notes and delegations, so cursors,
anchors, `relocated`, grouping and head polling keep their existing contract.

- Positions are microseconds; the route's `at` anchor is an inclusive Unix
  second. Reads anchor on the enclosing second and trim to the exact position.
- A page edge never splits a timestamp. When the last counted vote shares its
  time with the next one, the read continues with the gateway's `after` cursor
  (same filters, order and limit) until the time changes.
- A head poll reads every vote from its position on, at most 10 pages of 100.
  A poll more than 1,000 votes behind gets those first 1,000; the client's next
  poll continues from the new head.
- A gateway failure, a rolled-back cursor (`409`) or an unexpected shape is a
  `503` for a feed that includes votes. A notes- or delegations-only feed
  makes no gateway read.

## Behaviour changes

- **Votes are chain events.** The route returns every vote cast, so a DRep who
  votes again on the same action appears twice. The old log kept only each
  DRep's latest vote per action. Epoch counts and figures count the same raw
  events, so they reconcile with the list.
- **Figures choices are unknown.** `activity/epochs` counts votes but not their
  choices, so `votes.yes`, `votes.no` and `votes.abstain` are `null` (all or
  none). Pulse shows the total and omits the choice bars rather than drawing
  zeros. `delegations` and `notes` are unchanged.
- **Freshness.** `sourceUpdatedAt` takes the gateway tip time of the vote count
  instead of the newest vote time.
- **Unverified history.** Both routes answer `history: unverified` because no
  completeness attestation exists for activity history. `gatewayEnvelope`
  accepts that for these two routes, as it does for `search` (#633); the tip
  must still be current and on the configured network. Other native reads
  still require verified history.
- An epoch the indexed chain has not reached (the route's `404` with code
  `not_found`) has zero votes and no tip time. Any other `404`, such as an
  unknown route, is a `503`, never zero votes.
- Vote items take their action type from the event when the action list lacks
  the action.

## Caching

The page and figures caches are unchanged. Epoch vote counts are held for 60
seconds while open and 15 minutes once closed, per filter (bounded to 256
entries). A failed read is not held. One feed page reads its epochs' counts
six at a time.

## Rollout

`governanceActivity` is on for Preview and Mainnet in
`inventory/contabo/koios-gateway/dbsync.yaml`. Preview serves the live-cursor
contract, whose envelope carries `network`, `history` and `freshness`. Mainnet
still has `liveCursorContract: false`; the legacy envelope lacks those
fields and fails the provenance check, as every other native read does there.
That needs the gateway's live-cursor contract on Mainnet before this feed's
votes work there. No migration, environment variable or worker job.

## Verification

From `backend`, with `ACTIVITY_TEST_DATABASE_URL` pointing at a disposable
PostgreSQL database:

```sh
pnpm exec vitest run --config test/vitest-e2e.config.mts test/activity.e2e-spec.ts test/activity-figures.e2e-spec.ts
pnpm test src/activity src/governance/gateway-activity.spec.ts src/governance/gateway-votes.spec.ts
```

`test/gateway-actions.fake.ts` provides `fakeActivity`, an in-memory
`activity/events` and `activity/epochs` with the route's ordering, filters, `at`,
`after` and `limit`, fed from the spec's seeded `proposal_votes` rows.
