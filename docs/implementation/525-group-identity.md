# Directory identity and funding capability (#525)

## Contract

`directory-identity.contract.ts` defines required per-entry `officialUrl`,
`identitySource` (HTTP(S) URL, ISO read date, note), curated `aliases`, independent
`fundingRoles.recipient` and `.administrator`, typed `relationships`, and
`fundingModelReason`. Slugs remain stable identity keys; aliases are search names,
not redirects. Relationship types are `project-of` and `related-project`, each
with a target group slug, external fallback URL and its own dated source.
Every target must be present in the validated file; no self relationships.

Each role is `confirmed` or explicitly `none` with at least one dated evidence
source, or `unresolved` with a reason. Kind, wallet, process, treasury allocation
and relationships do not infer a role. Existing sourced programme administrators
retain that fact; own-project receipt remains unresolved. Both Amaru roles are
unresolved, even though its committee administers its own funds. PRAGMA has
explicitly evidenced `none` for both roles, following the approved spec identity.
Historical read dates are retained, not replaced with the import date.

`fundingModel: not-applicable` requires a reason, null decision mechanism,
empty filters and reported figures, and no cycles. PostgreSQL deferred guards
also reject a stored cycle when a later partial import changes its parent to
no-process. This applies to every group, not just PRAGMA. Related entries never
supply cycles, figures, mandates or permissions. PRAGMA uses a null logo fallback,
never Amaru's logo. The old `relatedOrganisation` field remains for existing
consumers; new internal links use typed `relationships` instead.

`proposalListRowSchema.attribution`, when imported, keeps `origin`,
`approvalProcess`, `administrator` and `recipient` as separate sourced facts.
The row's existing canonical `id` stays the award identity; another view is not
another award. An absent imported attribution remains absent, not a role-derived
claim. Known facts require a source; unresolved facts require a reason. A direct
award's administrator may explicitly be not applicable with evidence. No new
award/payment ledger, entity pairing, API filters or page UI is introduced here.

The publishable validator rejects DEMO- markers, TxPipe directory identities and
TxPipe reported/award/programme financial examples. It does not erase sourced
on-chain **proposal** records in the existing #370 snapshot merely because a real
proposal names TxPipe, or erase PRAGMA's historical membership description.
Those are not the fictional spec15 board examples. Original research remains
historical source material, not directly imported directory records.

## Versioning and operation

The original catalogue and `1796175000000-FundingGroups` remain byte-identical.
`catalogue-v2.json` is the reviewed, frozen forward catalogue; tests pin both
versions. Future editorial updates need a new version, not edits to these files.
`catalogue-v3.json` (#722) started as v2 plus the two Intersect upstream sources.
It is the editorial catalogue `seed-funding-groups.ts` imports; no migration pins it.

`1796389800000-FundingDirectoryIdentity` runs in TypeORM's migration transaction,
using the existing catalogue advisory lock. It snapshots the affected **existing**
group rows, installs no-process guards, then upserts the five reviewed identities.
It does not replace cycles, proposal lists, action memberships or chain data.
A pre-existing PRAGMA cycle causes the whole migration to roll back, not vanish.
The snapshot table `funding_directory_identity_previous` supports exact rollback:
rollback application code first; migration down restores previous group rows,
removes newly introduced group identities and drops its triggers/function/table.
It refuses to remove an introduced group if later cycles still reference it;
resolve later migrations first. No remote database was modified during this work.

The seed CLI now defaults to the current catalogue. Validate from `backend/`:

```sh
pnpm exec ts-node scripts/seed-funding-groups.ts --check
```

As before, an explicitly authorized seed import validates the whole supplied file
before one transaction, serializes imports and upserts only supplied groups/cycles.
**A supplied cycle replaces its curated record and memberships.** The checked
catalogue contains baseline cycle facts, not the later #370 proposal-list snapshot;
operators must include reviewed current proposal-list data before reimporting those
cycles. For an identity-only editorial import supply all relationship targets and
`cycles: []`. The forward migration itself is identity-only and avoids this reset.

## Guidance and verification

Read ticket #525 and its notes, linked #369/#362/#526/#527/#535 and discussions,
spec15 §§2.1/5/12/13, root AGENTS/CLAUDE, README, CONTRIBUTING, #369's implementation
record, existing migration/seed/service/tests and CI. The referenced `.claude`
constitution/spec directory is absent; the tracked spec15 is the applicable spec.
The newer PRAGMA decision in #525 supersedes #369's older four-group requirement.
GitNexus's remote index cannot resolve these modules or inspect this scratch clone;
local caller search and complete diff review supplement it, not a claimed clean
indexed impact result. The existing frontend proposal reader accepts and excludes valid no-process entries
from its process selector; direct proposal queries for them return a named 400
without cycle lookups. No page UI or queue package changes.

Tests cover required evidence, unknown relationships, no-process rejection,
sample rejection, frozen/raw catalogue round-trip, idempotent and concurrent seed,
retained-cycle rejection, migration up/down and pre-existing-data rollback, public
HTTP, and no Amaru-cycle inheritance. Run the entire backend suite with disposable
PostgreSQL and six workers; its database URL variables must point only to that
isolated database. Typecheck, lint, build and changed-file Prettier checks accompany
it. Remote CI is not watched or manually triggered. No production acceptance or
fresh external source verification is claimed by these schema tests.
