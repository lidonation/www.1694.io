# Entity public reads (#498)

Target: `release/2.0.0`. The #499 funds dependency is included from MR !863, head `2f2377fe`, preserving its commits. Merge !863 first where practical; this MR remains targeted at the release branch.

## Routes

- `GET /entities/:slug`: public identity, first three governance action ties, first three proposal ties, real entity funds, empty linked wallets and group/DRep pairings. `awardItems` lists the awards behind `awardedTotals` ([spec 908](../specs/908-funding-breakdown.md)).
- `GET /entities/:slug/governance-actions`: action ties, newest tie date first, stable action-reference tie-breaker.
- `GET /entities/:slug/proposals`: proposals, newest tie date first, source and proposal-id tie-breakers. Group-entities return 404 here; their profile omits `proposals` and `funds` entirely. Each proposal has `funding` with `requested`, `awarded` and `distributed`, here and in the profile preview: `{value, currency}` in `ADA` or `USDM`, or `{availability}` (`not published` or `not imported`) when there is no amount. A missing amount is never zero.
- `GET /entities/:slug/record`: safe public entries, newest timestamp then descending numeric id. No raw audit text is serialized.

Pages use `{data,totalItems,currentPage,itemsPerPage,totalPages}` and accept `page` (default 1) and `pageSize` (default 24, maximum 100). A profile preview uses page size 3. Bad known parameters are 400; unknown keys are stripped by the shared validation convention. Out-of-range pages retain the total and return an empty array.

Unknown slugs are 404, never an arbitrary fallback. Retired aliases return `{slug: <canonical>, redirected: true}` on every route, before loading detail data. This does not implement entity merging. All successful responses have `Cache-Control: no-store`; no shared response cache or audience-dependent branches exist.

## Source dates and boundaries

Identity fields have `value`, `source` (`public_record` or `entity`) and `recordedOn`. Links also have `kind`. A logo uses the existing catalogue schema, strips extra properties, and includes its permission statement and source date. Missing descriptions/logos are null, not inferred. Kind provenance is stored separately from editable name provenance. Status dates change only when the derived status changes, not when a claim count increases within the same status.

Apply `1796412000000-EntityProfileProvenance` after the registry migration. It adds kind provenance and status date columns plus a status-change trigger. It explicitly drains the deferred canonical-slug constraint before DDL, so both migrations can run in one transaction. Historical kind dates use the public name's curated source date; initial status dates use the first Record entry. No claim identity or account is read. The down migration removes only this migration's columns/function/trigger.

All ties and DRep associations are scoped to the existing `CARDANO_NETWORK` setting (`mainnet`, `preview` or `preprod`). Missing/unknown configuration returns 503 rather than silently reading mainnet. The shared indexed action title/type/status SQL is reused, with the observed chain epoch from `GovernanceService`. An unindexed tie still counts and retains its id/basis/date; its title/type/status are null rather than fabricated.

`proposal_source` is interpreted as the curated funding-group slug, the only available source namespace for the existing proposal lists. The proposal id (including a legacy alias) must resolve exactly once within that group's cycles. Missing/ambiguous membership or an unknown reached step is a 503, not a guessed group/status. Proposal pages resolve only their requested slice. Public group/cycle names and step labels come from the group's own snapshot.

`readAt` is the oldest source-read date represented by the profile, not the current request timestamp. Editorial data older than 30 days sets `stale`. For profiles with governance ties, unknown or more-than-two-epoch-old chain freshness also sets `stale`, using the existing action freshness helper. Identity, lists and #499's batch funds reader share one repeatable-read transaction connection and one observed chain epoch. This prevents mixed snapshots and nested pool acquisition under concurrent requests. Kind/status provenance dates and the indexed action source-read date participate in the oldest-source date and staleness. Dates are source freshness, not evidence that a claim or financial figure was verified.

## Public Record policy

The existing Record schema accepts arbitrary strings. Publishing every string could disclose a declined claim, a person's name or an open dispute. This read API publishes only the exact templates in `publicEntityChanges`; id, timestamp, fixed change text and one of the three author labels are the only returned fields. Unknown/free-form audit rows are private by default and do not enter the public total. It never rewrites/deletes an audit entry.

The initial registry entry is supported. Claim/detail publishers must use an allowed public template with no personal values. Wallet event methods/reasons need an explicit structured public event contract when #516 is built; arbitrary private reason text must not be added to this allow-list. Wallets remain empty as #498 requests.

## Funds integration

The profile imports `EntityFundsModule` and embeds `EntityFundsService.read()` for non-group entities, passing its transaction manager and observed chain epoch. It reuses the aggregate contract unchanged, including exact lovelace, source/date, zero, unpublished, not-attributable, stablecoin milestones and amounts per token (#872). `funds.sharedProjects` and `funds.contracts` are present only when there is something in them. `funds.paidInUsdm` is the sum of the payments on the entity's own USDM agreements, with its sources and oldest read date; those agreements are in no ada total, and one shared with another entity is left out and counted. `funds.onlyUsdm` is `true` when nothing tied to the entity is in ada (#884). `awardedTotals` stands beside `funds`: every program together, Project Catalyst included, one exact decimal per currency, with `missing` naming what it leaves out, as in the directory (#497). Group entities expose neither. The deployed network is always passed explicitly, so the dependency's mainnet default cannot override this API's fail-closed configuration policy. Funds source dates participate in profile freshness. The dependency migrations run before this profile's provenance migration.

The referenced `.claude/docs/project-constitution.md`, spec directory and template are absent in this checkout. Current `docs/specs/ui-ux/17-entities.md` is the applicable design source. The remote GitNexus index does not contain this new entity module and rejects this scratch checkout for change detection; local diffs, PostgreSQL tests and a manual whole-diff review supplement it.

## Verification

Use Node 26.13.1 and pnpm 12.21.0, installed from the frozen package lockfiles. The HTTP tests run the real profile module with a disposable PostgreSQL schema, fixture governance tip and no live chain calls:

```sh
cd backend
pnpm exec vitest run --config test/vitest-e2e.config.mts test/entity-profile.e2e-spec.ts
```

Coverage: unclaimed/group/DRep/no-action profiles; identity provenance; three-item previews and disjoint pages; invalid paging; network isolation; unknown/retired slugs; stable public Record ordering with declined/private rows excluded; extra logo-property exclusion; source staleness and unknown chain freshness; migration chaining/reversal and status date changes; missing proposal membership; a one-connection pool; old kind/status provenance and old index-read dates. This is local HTTP/database verification, not Preview acceptance or real-wallet testing.

Manual deployment jobs remain untouched: `app-preview`, `production`, and optional `weblate_screenshots` (allowed failure). Nothing is merged or deployed by this work.
