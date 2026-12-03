# Governance action analytics (#485)

Public read-only `GET /analytics/governance-actions?from=N&to=N`.
Same epoch validation, inclusive 73-epoch default and future clamp as Treasury.
A request is bounded to 4096 epochs, as DRep analytics; reversed or wider ranges
return 400. Source failures are independent; null data is never a synthetic zero.

## Requirements

- R1: validated route, default/clamp, coverage from 507, period/freshness metadata.
- R2: submitted per epoch/type and period-cohort outcomes at its last held epoch.
- R3: voting counts each epoch using the list/record status logic, with ratified
  awaiting enactment included only in live outcomes, not voting counts.
- R4: enacted-in-period timing rows, ratification epoch, both durations and
  medians overall/per type; info actions cannot enact, empty medians are null.
- R5: deposits equal #476's stored proposal pot exactly, independently available.
- R6: submitted period/since 507, voting now/treasury subset, enacted and voting
  closed in period, median enactment key figures.
- R7: receipt-bounded stale results, independent failures and before-record states.

## Decisions and sources

Ticket #485 and its linked #476/#477/#412/#272/#489/#491 govern, with the
Analytics spec pinned at 5d57a5c6 (§7.1/8/9). This backend-only ticket
introduces no UI and does not claim visual acceptance.

Use the existing public type slugs, never duplicate display names. All seven
rows are retained. Outcome totals reconcile with the submitted cohort. Timing
counts only actions enacted in the selected held period, even when submitted
before it; medians of an even-sized set are the arithmetic mean. Voting closes
on ratification, expiry or dropping (enactment is a defensive fallback); the
expiration boundary is the epoch *after* expiration_epoch, matching the APIs.

"Now" is the last successfully synced epoch bounded by chain epoch, independent
of a historical selected period. All period figures stop at the receipt. Since
507 means through now. Both values expose their through epoch. An incomplete
facts backfill makes actions unavailable rather than an understated count.

Deposits use network-scoped treasury_epochs.deposits_proposal and its atomic
receipt, not proposal deposit arithmetic; income reconciliation is irrelevant
to the validity of pots. Missing epochs give partial coverage, never zeros.
No migration, indexer change, UI, new configuration or remote deployment.
