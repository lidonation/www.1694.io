# DRep delegation history on the Timeline and in notifications (#781)

## Goal

The DRep Timeline's Delegations filter lists real arrivals and departures for
each DRep, and a signed-in DRep is told on the channels they chose when
delegators arrive or leave. Both read one source: the gateway's per-DRep
delegation history route from infrastructure #128.

## Source

`GET /api/v2/governance/dreps/{drep_id}/delegations?from_epoch=&to_epoch=&after=&limit=`
(see [cardano-api](../cardano-api.md#per-drep-delegation-history-781)).

- `from_epoch`..`to_epoch` is inclusive and at most 100 epochs. Longer ranges
  are read as consecutive newest-first windows.
- Rows: `direction` (`arrived` | `left`), `cause` (`delegation` |
  `deregistration`), `stake_address`, `previous_target`, `new_target` (DRep ID,
  `drep_always_abstain`, `drep_always_no_confidence` or `null`), `lovelace`
  (string or `null`), `tx_hash`, `cert_index`, `epoch`, `slot`, `at`.
- `delegation_through_slot` and `coverage.through_*` give the verified
  checkpoint the walk is pinned to. Nothing after it is shown or sent.
- `503 index_incomplete`: the checkpoint is missing. Treated as unavailable.
- Rows are validated with zod; a malformed row fails the read.

## Timeline

- `GatewayDRepDelegations.read(drep, from, to)` walks the windows, held for a
  minute per DRep and range; failures held for 5 seconds. At most 50 pages
  (5,000 movements); a walk cut there reports `partial` and hides the partly
  read oldest epoch.
- `loadDRepTimeline` reads from the DRep's first registration epoch (epoch 0
  when no registration is known) to the current epoch, so older pages need no
  further reads. History before the cursor is therefore always available on the
  Timeline; there is no separate backfill.
- `arrived` → `delegation` entry with `from` = previous target; `left` →
  `undelegation` entry with `to` = new target. A `null` target is `none`
  (first delegation / stopped by deregistration). Entries keep the existing day
  bundling into `bundled_delegations`; an unknown amount makes the bundle's sum
  unknown.
- `completeness.delegations`: `available` when the whole range was read,
  `behind` when the checkpoint trails the tip, `partial` when cut at the read
  bound, `unavailable` when the route failed or answered `503`. A failed
  delegation read leaves votes and site events in place; the feed shows the
  existing "unavailable" copy instead of failing the whole chain source.
- Numbers panel: `delegationChanges` (joined, left, net lovelace) over the six
  figure epochs come from the same read; `null` (unavailable) when the read
  fails or was cut; `netLovelace` is `null` if any amount is unknown; `toEpoch`
  stops at the checkpoint epoch.

## Notifications

- Event `drep-delegation` ("Delegators join or leave you"), role `drep`,
  channels `site`, `telegram`, `discord`, each switchable.
- Notice kind `DelegationChanged`, mapped to `drep-delegation`.
- Producer `DRepDelegationNotices` (backend, `@Interval` every 15 minutes, under
  the `adder-notifications` switch, like the other Voting Center notice
  producers). It runs in the backend rather than `queue-backend` because the
  notice pipeline (`VotingCenterNotices.accept`, preferences, chat fan-out)
  lives there.
- Recipients: identities in `notification_recipient` with role `drep` and a
  valid DRep ID, unless they switched the event off on all three channels.
  Followers of a DRep are not notified (product decision, 2026-12-19).
- Cursor: `notification_drep_delegation_cursor(drep_id, through_slot,
  through_epoch)`. First run stores the current checkpoint and sends nothing
  (no notice backfill). Later runs read from the cursor's epoch to the current
  epoch, take rows with `slot > through_slot` (all at or before the new
  checkpoint), and in one transaction under `NOTIFICATION_LOCK` move the cursor
  with a compare-and-swap and accept one notice. A failed read (including
  `503`) or a cut walk holds the cursor. Retries and concurrent runs never
  duplicate: the cursor swap claims the batch, and the dedupe key is
  `drep-delegation:{afterSlot}:{throughSlot}`.
- Copy: "3 delegators joined with ₳120k, 1 delegator left with ₳4k in epoch
  610." with a "See your Timeline" link to
  `/dreps/{id}/timeline?category=d&cursor={toEpoch}`. Amounts are compact ₳,
  rounded down; an unknown amount reads "with an unknown amount".

## Out of scope

- Notifying followers of a DRep.
- Notices for movements before a DRep's cursor was created.
