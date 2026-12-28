# Funding groups and cycles (#369)

## Contract

`GET /funding-groups` is public and carries `Cache-Control: public, max-age=60`.
It returns groups by numeric `position`, each with the complete group record,
its ordered cycle summaries and `defaultCycle`: the highest-position cycle with
at least one curated governance-action record. An empty group has `cycles: []`
and `defaultCycle: null`, not a fabricated year. A mandate counts as a record.

`GET /funding-groups/:group/cycles/:cycle` returns `{group, cycle}`. Cycle details
include both required ISO calendar dates, their meaning, manual stale flag,
ordered steps, cycle-specific poll threshold, sources and provenance, mandate
and action mappings, and reported figures. Missing group/cycle responses are 404
with `code: unknown_group` or `code: unknown_cycle`, respectively; both name the
requested slug. No redirect from `pragma`. Slugs are opaque; order never parses
a slug, label or date. Each answer reads one consistent PostgreSQL statement.
No cookie or GovTool call is involved. Logo paths refer to the frontend origin.

## Reviewed inputs

The immutable initial `backend/src/funding-groups/data/catalogue.json` loads four
groups, two Intersect cycles and 52 action memberships (including mandates).
`research-2026-11-19.json` preserves the full original dataset and its VERIFIED,
REPORTED, DERIVED, MATCHED and UNKNOWN annotations. It is the unchanged value-level
snapshot from design Files `d4e1ce52b996460cb01e62f7d61e18b9`, not live chain data.
The normalized records use lowercase marks in `evidence` and action/figure rows.
An evidence path applies to that subtree; `*` is the specification baseline and
a more-specific path overrides it. Reported figures have their own mark and date.
Source `parts` names what was read; source read dates are historical, not freshness
claims. No metric is silently substituted for a source that disagrees.

Spec09 decisions 27–40 supersede the research's earlier PRAGMA group, legacy
slugs and unresolved 2025 dates. Amaru's committee administers its funds;
PRAGMA is only its related organisation. The cycle slugs follow the ticket.
Research-only `intersect-direct` and the unfunded DAO request are not cycles in
this initial registry. Their raw research remains available for later work.

`deferred-cycles.json` is **not imported**. It preserves five agreed records with
unset dates. Importing any of them without both dates fails before any write,
with the group/cycle and missing field named. SQL NOT NULL and finite ordered
date constraints also reject writes that bypass the seed. No day is inferred
from a month, enactment, transaction or final milestone. A fixture supplying dates
proves every agreed opaque slug can resolve; those fixture dates are not seed data.
Migration `1798435200000-BuilderDaoRounds` has since imported both Builder DAO rounds
from their own dated file; see [the member rounds spec](../specs/builder-dao-rounds.md).

| Cycle | Missing dates |
| --- | --- |
| Amaru Treasury Withdrawal 2025 | Start; end is 31 December 2025, the budget/contract expiry |
| Amaru Treasury Withdrawal 2026 | Start; end is 31 December 2026, the budget end |
| Cardano Builder DAO Round 1 | Start and end; imported later with both dates |
| Cardano Builder DAO Round 2 | Start and end; imported later with both dates |
| Cardano PRIME | Start and end |

Intersect 2025 uses 1 April to 5 May 2025 (anchor, spec09 decision 37). Intersect
2026 uses 16 April to 12 June 2026 (poll close), not 19 June's audited results.
The original research preserves the separate event dates. Dates bound the
published process; they do not automatically open/close a poll or authorize a write.
No BUDGET_CYCLE_CONTEXT provider is registered: proposal-id authority and the local
poll registry belong to #474, with this registry as a prerequisite, not a bypass.

## Maintenance and migration

`1796175000000-FundingGroups` runs with the backend's startup migrations
(`migrationsRun` outside `NODE_ENV=development`; locally use `pnpm migrate:up`). It
creates only `funding_groups`, `funding_cycles`, `funding_cycle_actions` and an
action lookup index, then loads the initial catalogue transactionally with its own
SQL, independent of the seed helper and runtime schema. `funding-groups.migration.spec.ts`
pins the catalogue bytes and proves the raw rows equal a validated seed import.
It does not depend on governance actions already being indexed, and an action may
belong to multiple groups/cycles. Membership uniqueness is per group/cycle/action.
Roll back application code first, then migration down; down deletes these curated
records, not chain data. No environment variable or production secret is added.

Initial migration inputs are historical: do not edit the initial data or
migration to publish later changes; the pinned hash test fails if the catalogue changes. Add a reviewed versioned catalogue and a new
migration or run the explicit seed CLI under an authorized operator. Include both
source-backed dates and the date meaning; only then move a deferred cycle into the
new publishable catalogue. Never execute the deferred file as a workaround.
Update sources, read dates and evidence when a process/step/threshold/link changes.
The manual `stale` flag is editorial and initially false, not an age calculation.

Validate without connecting to any database, from `backend/`:

```sh
pnpm exec ts-node scripts/seed-funding-groups.ts --check
pnpm exec ts-node scripts/seed-funding-groups.ts --check path/to/reviewed-catalogue.json
```

Import only after the migration, with the intended DATABASE_* environment already
set by an authorized operator:

```sh
pnpm exec ts-node scripts/seed-funding-groups.ts path/to/reviewed-catalogue.json
```

Imports validate the complete supplied payload first, serialize concurrent imports
with a transaction advisory lock, upsert groups/cycles, and replace action memberships
only for explicitly supplied cycles. Omitted groups/cycles are retained. Intentional
deletions need a reviewed migration; there is no admin HTTP write endpoint.
Position swaps are allowed by deferred unique constraints. Invalid or failed imports
roll back completely. Every supplied cycle must name a group in the same payload.

## Assets and sources

Official files are shipped whole under `frontend/public/images/funding-groups`.
Logo source URLs, actual fetch date 2 December 2026, Darlington's permission and
light/dark treatments are in each record. Empty alt text beside the written name
is the downstream renderer's responsibility. The two DAO themes share one file.
All nine original fetches returned 200; SVGs contain no script, external resource
reference or foreignObject. No image was recoloured, cropped or redrawn.

Rechecked 2 December: Intersect's participation shell, PRAGMA, Amaru treasury,
Builder DAO site, KPI dashboard and PRIME page return 200. This is availability,
not proof that a JavaScript app's data or every claim is readable. Builder DAO's
roadmap still gives months only. Amaru's treasury contract document still states
31 December 2025 expiry but no day-specific start. No newer authoritative dates
were established for the deferred records. No outside party was contacted.

Builder DAO reported figures retain the source names/URLs/read dates from research.
The exact per-figure pages were not established: the anchor track-record section
and KPI dashboard remain source-level citations. This is an explicit content
acceptance blocker, not independent verification. Quoted '11.1 M ADA across 34
proposals' remains text; chain payments are not relabelled companies/projects.
Existing Category/Committee URL keys and values are copied into reviewed data
from the baseline ProposalFilter; no group literal exists in new service code.

## Verification

Focused tests: `FUNDING_TEST_DATABASE_URL` names a disposable PostgreSQL database
(set in CI's `test_cardano_quota` job against its disposable `postgres:17` service);
`pnpm test src/funding-groups` creates/drops its own random schema. Coverage includes
real HTTP, unknown/cross-group slugs, ordering/defaults, fifth-group data, missing,
invalid and reversed dates, concurrent/idempotent seed, action replacement, related
organisation, differing Intersect steps/thresholds, reported text and migration down/up.
The seed CLI's `--check` path validates the same runtime Zod contract.

Full-suite evidence and remaining baseline failures are recorded in the MR, not
claimed resolved by this registry. Remote CI is not checked. `app-preview` and
`production` remain human-authorized deployment jobs; `weblate_screenshots` is
manual/allow_failure and unrelated. No job was triggered, retried or approved.
