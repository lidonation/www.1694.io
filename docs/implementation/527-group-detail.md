# Group detail API (#527)

`GET /funding-groups/:slug?cycle=<slug>` is a public, read-only endpoint.
Unknown directory slugs return 404 with `code: unknown_group`, never Intersect.
The existing menu, cycle, cycle-summary and mandate endpoints are unchanged.
There is no new migration, environment variable, seed, frontend or queue change.

## Response

`group-detail.contract.ts` defines the public shape:

- `identity`: stable slug/name/kind/label and per-entry `identitySource`. A single
  curated `entity_groups` pairing returns `variant: entity-linked` and only the
  entity ID, canonical slug and established profile href, without group biography,
  logo or official site. Unpaired groups return `variant: standalone`, their
  original logo/description and official URL with destination host. Pairings are
  read, never created or inferred from names, roles or wallets. Multiple pairings
  return 503 with `group_identity_ambiguous`, never a guessed entity or duplicated
  standalone biography.
- `relationships`: independent typed targets and dated sources; no inheritance.
  `fundingRoles` preserves confirmed, none and unresolved evidence separately.
- `process.status`: `published`, `dates-unconfirmed`, `no-process` or `read-failed`.
  A process retains its funding model and stored decision explanation/mechanism
  even when no cycle can be published. `no-process` contains only its reason:
  PRAGMA has no cycles, figures, mandate or budget-record handoff here.
- Published cycles carry native state, exact SQL calendar dates, meaning, dated
  provenance, sorted steps and record availability, newest configured position
  first. State is editorial, not recomputed from today's date. Publication checks
  the existing cycle validator plus a resolved `dates` evidence entry whose source
  keys exist. Invalid, missing, inverted or impossible dates are never selectable.
  Snapshot rows are not transferred into the process response merely to count them.
- `defaultCycle`: highest configured published cycle with action or proposal
  records. Absent selection uses it. Invalid or structured selection uses only
  that group's valid default and sets `correction.corrected`; a structured
  (non-string) value is not echoed, so `requestedCycle` is `null`. If none exists,
  selection is null and status is `dates-unconfirmed`. Explicit valid historical
  selections remain selectable. PRAGMA ignores/removes any selection with notice.
  On process read failure no URL correction is asserted.
- `process.participation` (#532): the group's curated participation link or
  `null`, and each published cycle's `stale` flag and DRep-poll `pollThreshold`.
  The page decides when a participation link applies; the API never does.
- `process.budgetRecords`: the canonical proposals route with `group` and selected
  published `cycle`, or just `group` when dates/default are unresolved. This does
  not make quarantined cycles selectable. It does not assert complete historical
  coverage.
- `ownWork`: only imported rows with explicit known recipient attribution to the
  directory slug or its single paired entity ID. Administrator, vendor name,
  relationship, programme allocation and wallet are never recipient evidence.
  A canonical row ID appears once across cycles; no financial totals are summed.
  The deterministic first occurrence follows configured group order then newest
  cycle order. Each record retains independent attribution dimensions, measured /
  reported / not-published money, status evidence, dated source links and the
  established proposal detail href. Raw internal `detail` is not exposed.
- `provenance`: original source/check dates, evidence marks and explicit limits.
  Empty own-work coverage says `no-verified-records`, not zero funding. A sourced
  no-recipient role says `not-applicable`. All initial recipient roles other than
  PRAGMA remain unresolved; this endpoint does not claim newly verified awards.

Identity is read before process/history; those two blocks fail independently and
return `read-failed`, retryability and no stale totals. Healthy answers are public
cacheable for 60 seconds, partial failures are `no-store`, and no cookie is set.
Identity/registry failure remains an HTTP failure, not an empty funding state.
Cycle figures and mandates are deliberately excluded and still fetched separately.

## Sources and decisions

Ticket and linked #525/#370/#371/#531/#532/#535/#362, spec15 §§4–5/12/13, root
AGENTS/CLAUDE/CONTRIBUTING/README, backend README, existing funding contracts,
migrations, seed and SQL/HTTP tests, entity registry/profile and CI informed this
change. `.claude/docs` constitution/specs referenced by CLAUDE are absent; tracked
spec15 supplies the specification. GitNexus cannot resolve these newer symbols or
access this isolated checkout; local caller search and full diff review supplement
that unavailable graph check. OCR 1.13.13 supplies the final file/rule checklist; the tracked repository
rules and every changed file are also reviewed directly.

The approved #369 implementation record resolves the older spec15 Intersect 2026
ambiguity: both Intersect cycles are already published, with 2026 ending at the
12 June poll close, not 19 June audited results. Frozen catalogues/migrations stay
unchanged. Amaru, DAO and PRIME retain unresolved cycles; no research fixture is
promoted. Entity pairing curation and page changes remain #535, not this API.

## Verification and release

Run in `backend/` with Node 26.13.1 and the pinned package-manager dependencies:

```sh
pnpm test --maxWorkers=6
pnpm typecheck
pnpm lint
pnpm build
pnpm exec prettier --check src/funding-groups/group-detail.* src/funding-groups/funding-groups.module.ts test/group-detail.e2e-spec.ts
pnpm test:e2e --maxWorkers=6
```

Database tests require only disposable PostgreSQL: set the test database URL
variables for the suites being run, including `FUNDING_TEST_DATABASE_URL`. Each
registry/HTTP test creates and drops its own random schema. Whole-AppModule tests
also require migrated disposable application PostgreSQL, isolated Redis, a test
JWT secret, valid test GovTool encryption settings, `PDF_BASE_URL` and
`CARDANO_NETWORK=mainnet` for the existing action/entity fixture. Never point any
of these settings at a deployed database or use production secrets.

The Activity plan acceptance fixture is sensitive to PostgreSQL JIT compilation
overhead. Local verification uses JIT disabled on the disposable test databases,
without changing its existing 180-second timeout, query-plan assertions or data.
No test is skipped or weakened for this feature.

No remote CI is manually triggered or watched. Release owners retain the existing
manual `app-preview` / `production` website deployment gates; this endpoint needs
only the backend image from the release. `weblate_screenshots` is an optional,
allow-failure manual job, unrelated to this API-only change. No indexer deployment
is needed. After an authorized release deployment, smoke the five detail slugs,
an invalid cycle, PRAGMA's ignored cycle and an unknown slug. Nothing in this
implementation merges or deploys the MR.

Final affected-package results: 1,774 unit/integration tests and 187 HTTP tests
pass with no skips; typecheck, lint (zero errors; existing warnings), build and
changed-TypeScript Prettier checks pass. Changed files have zero lint warnings.
The full-diff inline adversarial review has no remaining findings. Unit tests use
a minimal environment (database URLs only); whole-app HTTP tests use the explicit
test environment above. Inherited network/GovTool settings must not leak into
unit cases that test missing configuration.
