# Funding directory API (#526)

`GET /funding-groups` returns `{ total, count, entries }`: counts are directory
entries before and after filtering, not financial totals. It is public and
session-independent. Successful reads use `public, max-age=60`; partial or whole
figure-read failures use `no-store` while keeping the identity visible.

## Query

- `q`: trimmed, case-insensitive literal substring of a published name or curated
  alias, never a description, source address or page text, at most 200
  characters. Empty means all names.
- `kind`: `mbo`, `dao`, `group` (the stored kinds are MBO, DAO, Group).
- `role`: `recipient`, `administrator`, `both`. A filter requires confirmed facts;
  `both` requires both independently. A process, kind or grant amount proves neither.
- Filters combine with AND. Entries sort by published name A–Z with a stable slug
  tie-break. Unknown/repeated/malformed known fields return a field-naming 400.
  Unknown parameters are ignored; there is no active filter.

## Card facts and funding

Each entry retains the catalogue identity, kind/label, logo and permission,
per-entry identity provenance, independent role facts and typed relationships.
`fundingRole` adds the display label with the same sourced facts. The existing
`cycles` and `defaultCycle` remain available for the proposals menu.

`fundingSummary` is one of:

- `not-applicable`: model and label **Not applicable**, with the sourced catalogue
  reason. There are no numeric fields, cycles or figures in this summary. PRAGMA
  never inherits Amaru's process or figures.
- `available`: the model and `current` block. `scope` is **Current**, `cycle` names
  its label, state and confirmed dates, and `kind`, `cards` and `bySource` reuse the
  cycle-summary contract without recomputing amounts or conflating releases with
  recipient payments.
- `unavailable`: **Current cycle unavailable**, a reason, and optional `historical`
  block explicitly scoped **Historical**, with its own cycle label/state and
  source/read dates. A failed whole-summary read sets `retryable: true`.

A current cycle must contain today's **UTC date**, inclusively, within its stored
confirmed start/end dates. Position and the proposals menu's default do not prove
currentness. With no containing cycle, only the most recently ended, dated cycle
may be shown as historical. No unresolved research date is promoted to a seed.
Only confirmed administrators get administration figures; unresolved roles remain
unverified. A recipient-only entry does not get a fabricated administration total.

The proposals client's shared schema accepts both the counted envelope and the
legacy array for rollout compatibility, validating each entry and removing
no-process entries from that menu. The menu keeps catalogue `position` order
rather than the directory's alphabetical order. Deploy the updated frontend parser no later
than the API, since older clients expect an array. This ticket builds no new UI.

## Local verification

Use Node 26.13.1 and pnpm 12.21.0. Point `FUNDING_TEST_DATABASE_URL` only at a
**disposable local database** and run `pnpm --dir backend test src/funding-groups`.
The suites create/drop random schemas and exercise PostgreSQL plus the HTTP
validation and cache headers. Other backend SQL suites have their own test-URL
flags; never use a deployed database to satisfy them.

Run `pnpm --dir frontend test src/tests/fundingDirectoryResponse.test.ts` for
legacy/envelope parsing and malformed response rejection. Full package checks,
review evidence and known limitations are recorded in the MR, not in this guide.
No migration, environment variable or seed change is introduced by this ticket.
