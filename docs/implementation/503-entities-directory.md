# Entities directory implementation

## Scope and sources

Implements [#503](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/503)
against `release/2.0.0`, [spec 17 section 5](../specs/ui-ux/17-entities.md#5-the-directory)
and its section 19 criterion 16. Dependencies #497, #501 and #502 were on the
starting target. Sources consulted: ticket body/comments and linked tickets,
root and frontend READMEs, CONTRIBUTING, AGENTS, CLAUDE, release stack spec 07,
entity registry/funds contracts, existing directory and UI component patterns.
The project constitution referenced in CLAUDE was absent; no `.spec` directory
was found. Penpot's file API answered, but native board render comparison was
not performed. The written spec and existing token/component system are the
implementation baseline; exact live-board visual parity is unverified.

## Requirements and retained checks

| ID  | Contract                                                                                                 | Coverage                                                                                                                                |
| --- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Public directory, breadcrumb/title/lead, footer destination and metadata; child routes stay unpublished  | `Entities/routes.cy.ts`, `Entities/directory.cy.ts`, `entityRouteResponse.test.ts`, `sitemapInventory.test.ts`, `entityPages.test.ts`   |
| R2  | URL-only search/kind/profile/page; canonical corrections, reset and browser return                       | `entityDirectory.test.ts`, `entityDirectoryUrl.test.tsx`, `Entities/directory.cy.ts`                                                    |
| R3  | Validate public API; 24 cards/page; permissioned logos; exact/nonpublished/group/nonattributable figures | `entitiesResponse.test.ts`, `getEntitiesPage.test.ts`, `EntityDirectory.test.tsx`, existing `EntityParts.test.tsx`, browser grid checks |
| R4  | Default/five/loading/error/stale/empty/no-match/filtered, visible label and announced counts             | `EntityDirectory.test.tsx`, `Entities/directory.cy.ts`                                                                                  |
| R5  | Sparse/dense viewport/theme coverage and keyboard/agent accessibility                                    | `Entities/directory.cy.ts`, `entities-keyboard.mjs`, `EntityDirectory.test.tsx`, `SearchField.test.tsx`                                 |

## Decisions and boundaries

- Reuse the DRep frame and shared toolbar/state primitives. `DirectoryResults`
  remains its DRep-specific server fetch adapter rather than coupling Entities
  to DRep data. The entity server/client adapter uses the existing URL helpers.
- The backend sorts names and supplies a fixed page size. No client-side ranking,
  storage restoration, claim flow, profile implementation or translation approval.
- Local dates and permissioned asset paths mirror the backend rather than
  inventing request timestamps or remote logo permissions. A failed refresh
  retains existing rows and exposes the stale warning.
- A persistent polite result-count region announces changed results. Search keeps
  its editable whitespace while the address trims its outer whitespace. Filter
  and page edits compose even before prior navigation responses arrive.
- Added draft translations to satisfy catalog parity without new English-debt
  exemptions. Native-speaker review and glossary decisions remain #523.
- GitNexus remote index did not contain the new symbols and cannot read this
  local worktree. Impact/detect calls were attempted; direct reference and full
  diff review were used instead, not described as a clean graph analysis.

## Verification matrix

Production Chromium renders and Cypress assertions cover 5 and 512 entries at
375 and 1280 px in both themes (eight combinations), plus long German/Japanese
kind labels at 375 px. They assert no horizontal overflow, expected card counts
and pagination visibility. The same spec exercises search, either/both filters,
page two, refresh, browser Back from an unbuilt profile, canonical correction,
all list states and whole-main axe. Native Chromium checks ArrowDown, Escape
and returned focus. Exact live Penpot parity and production API smoke remain
separate, unperformed checks. This is not a WCAG conformance claim.

The responsive classes are one column below 768, two from 768, three from 1024,
and four from 1536. Tests use six Vitest workers with no configuration weakening.
The shared search width regression found during review has a retained test.
A rebased full-suite run also exposed a pre-existing Pulse focus-test race:
`findByRole` could resolve before its passive focus effect. That assertion now
uses the existing `waitFor` with the same focus expectation and default timeout;
no product code, skip, retry setting or test threshold changed.

## Human release steps

No migration, secret or environment change. The release's shared manual
`app-preview` deployment and eventual `production` job are unchanged and must
be operated by a human; no job was triggered. `weblate_capture_upload` is an
optional existing release job, not a feature deployment dependency. Smoke the
footer destination, search, both filters, pagination and return after promotion.

## Review follow-up

The public read now rejects a page whose row count disagrees with its total and
requested offset. Missing, extra and short intermediate pages cannot render a
misleading blank or incomplete result grid. Partial final pages and empty
out-of-range pages remain valid so the URL can correct to the last page.
Retained request tests reproduce both malformed and valid boundaries, and the
browser spec checks last-page correction for both populated and empty catalogues.
The empty-state action reuses `headerDestinations.onChain` rather than maintaining
another copy of that route.

The CI runner's retained active-spec timing check initially failed because both
Entities specs were absent from `cypress/spec-timings.json`. Their entries now use locally measured production runtimes (38s/8s), not CI
measurements; no spec was excluded, quarantined or disabled to satisfy the gate.

A repeated production browser run exposed a race in the busy-state test's 600ms
response delay: the loading view could disappear before Cypress observed it.
Both the client read and its parallel RSC seed are now held until the unchanged
loading assertion succeeds, then released and awaited. No retry or timeout threshold was increased.

## Release integration

The merge with the published profile work (#504) keeps both translation
namespaces, publishes directory and profile sitemap entries together, and leaves
only the five unbuilt child routes guarded. The directory browser runner composes
the existing profile fixture with the shared directory API fixture so the shared
route spec can read both published page families. The profile-only runner retains
its existing default inventory behavior.

No new local tests were run for this conflict resolution and CI was not awaited.
