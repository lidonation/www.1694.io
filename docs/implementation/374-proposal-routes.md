# Proposal route migration (#374)

Started 2026-12-02T15:42:34Z. Base and target: `release/2.0.0`.

## Locked requirements

- R1: Move the current budget list and detail to `/cardano-governance-proposals`
  and `/cardano-governance-proposals/[id]`, without redesigning their content,
  API requests, polling, error states, or interactions.
- R2: Exact old list/detail paths redirect on the server with permanent status,
  preserving every query value, duplicate parameter and supported locale in one
  hop. Unknown descendants do not redirect to home.
- R3: Internal proposal hrefs, copied URLs, route inventories and tests use the
  new path. Header/mobile/footer navigation is not rebuilt here.
- R4: `/cardano-governance-actions`, `/cardano-mbos-groups` and
  `/cardano-funded-entities` reuse ComingLater: one h1, no lower heading,
  localized subject/design-in-progress sentence, shared badge/breadcrumb/home
  action, metadata title and noindex. No action-detail placeholder is added.
- R5: Localized canonical destinations answer directly with a canonical on
  the new path. List canonicals retain meaningful list state, exclude tracking,
  and noindex filtered variants. Placeholders stay noindex.

## Decisions and boundaries

The five-minute question window used these defaults: keep the existing bare
language chooser; move the current implementation rather than the older ticket
snapshot. The current list has no layout file. Server metadata wrappers may
surround otherwise unchanged client content. Bare old paths redirect once to
bare new paths, which keep the site's HTTP-200 noindex language chooser and
English fallback. Browser language selection is not an extra HTTP redirect.
Six locale-prefixed destinations are the canonical content URLs.

Source context: #374 body and all comments, #245/#260 and linked phase tickets,
root README/CONTRIBUTING/AGENTS/CLAUDE, spec 09 sections 3/5/8.3/15 and locked
stack decisions, reader-routes, public metadata, bare-route policy and relevant
CI/browser/localization contracts. `.claude/docs/project-constitution.md`,
`.claude/docs/specs` and `.spec` are absent in this fresh target checkout;
`docs/specs` is the current tracked specification source. No adjacent task-local
instructions exist in this isolated clone. No backend/schema/seed changes.
Existing shared shell and ComingLater tokens/components are reused, not redrawn.
The historical placeholder boards are not a claim that the later features are
still undesigned. Native-speaker approval is not claimed for new draft copy.

GitNexus impact was attempted for ProposalCard, ProposalDetailPage,
comingLaterMetadata, getComingLaterProps and publicRouteMetadata. The graph
finds no callers for the legacy components and does not index the newer helpers;
risk is unknown, not low. Direct source-reference review supplements it.

## Slices

1. Contract (this document).
2. Server migration, canonical wrappers and link/test updates (R1–R3, R5).
3. Three shared placeholders and six-language drafts (R4).
4. Full local verification and adversarial full-diff review.

## Verification

Local verification is complete as detailed below. No remote CI, deployment,
merge or native accessibility acceptance is claimed. No remote manual job will be triggered by this task.

## Implementation and evidence

R1–R3/R5: `99b8b722` moves the list byte-for-byte to `content.tsx`, adds
server metadata wrappers, moves the existing detail page to `[id]` and updates
only its parameter alias and breadcrumb addresses. ProposalCard's ordinary and
copied links retain locale. There was no list layout left to move.

The proxy handles only the exact old list and one-segment detail, before locale
selection. It returns 308 for GET and HEAD and preserves all query values,
including repeated keys. The live Next/Cypress request stack normalizes encoding
(spaces may use `+` instead of `%20`) and groups repeated keys; byte-for-byte
encoding/order is not the contract. The production assertion compares decoded
key/value multisets while preserving repeated values, not a collapsed object.
A config-redirect experiment was discarded because its testing helper collapsed
repeated values; no configuration experiment remains in this diff.

R4 reuses the established ComingLater component and metadata helper. Titles use
the existing navigation names (On chain / MBOs & Groups / Cardano Entities);
new six-language draft sentences explicitly say each subject is being designed.
No on-chain action detail or votes placeholder is created. The original shared
heading, badge, spacing, breadcrumb and home-action presentation is unchanged.

### Local verification

Runtime: Node 26.13.1, pnpm 12.21.0, lockfile frozen; no dependency changes.
All frontend Vitest tests pass: **3,009** across 312 files, zero failures/skips (six workers).
`pnpm format`, `pnpm lint`, `pnpm typecheck` (app and Cypress), and `pnpm build`
pass. Lint retains pre-existing warnings outside the changed files; changed
migration/runtime files have no lint warnings. Existing test-library/translation
baseline diagnostics remain warnings, not skipped assertions.

Production Chrome for Testing 158, no retries: **24/24** Cypress tests pass:
14 route/placeholder tests, seven existing cycle-list journeys, three detail
error/bookmark journeys. The HTTP matrix covers bare plus six locales, old
list/detail, GET/HEAD, all six historic query keys and repeated categories,
one-hop 308, direct 200 canonical destinations, all three placeholder families
and real unknown-route 404s. Twelve placeholder renders cover three pages ×
375/1280 px × light/dark, with real fonts, no horizontal overflow, named focused
home actions and axe on main including colour contrast. Six existing list
screenshots cover 375/768/1280 px in both themes. Unit coverage also checks all
18 localized placeholder combinations. Screenshots are evidence of rendering,
not Penpot pixel-parity or native-screen-reader sign-off. Neither a real live
bookmark/data request nor native-speaker approval is claimed.

Reproduce from `frontend/` (Node 26.13.1, pnpm 12.21.0):

```sh
pnpm install --frozen-lockfile
pnpm format && pnpm lint && pnpm typecheck
pnpm test --maxWorkers=6
NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=6144 \
NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_NETWORK_MODE=testnet \
NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19450 \
NEXT_PUBLIC_BASE_URL_GOVTOOL_API=https://be.preview.gov.tools \
NEXT_PUBLIC_IPFS_GATEWAY=https://ipfs.io \
NEXT_PUBLIC_PDF_BASE_URL=https://pdf.example.invalid pnpm build
CYPRESS_BROWSER=/path/to/chrome pnpm test:proposal-routes
```

The focused browser runner requires that loopback-API production build (do not
reuse a build pointing at a live API), starts its own standalone server on
19451, uses the existing Cypress fixtures/intercepts, disables retries, and
stops only its own server. Tests are automatically included by the existing
Cypress inventory, without CI changes. Backend/queue code is untouched, so their
suites and the unrelated full browser inventory were not run for this migration.

GitNexus's pre-commit `detect_changes` cannot inspect the isolated scratch clone:
its server owns a different repository root and rejects this clone as a foreign
worktree. This is a tooling limitation, not a clean graph result. Manual full
diff/call-site review and the route filesystem/browser matrices replace it here.
Remote CI remains not checked. No manual jobs need running to review the MR.
Existing release jobs `app-preview`, `production`, and optional
`weblate_screenshots` remain human-operated and untouched; no new rollout step,
environment variable, migration, seed or deployment requirement is introduced.


### Final review

Rebased before first push onto release `1af299c3` (the intervening response-image
feature is not part of this MR), then repeated format/lint/types, all unit tests,
production build and all 24 focused production browser tests. `pnpm
test:icons-bundle` also passes: 34 icons, 15,239 bytes with React external.
OpenCodeReview 1.13.13 delegate mode supplied file/rule coverage; all changed
files, including its excluded tests, were reviewed manually. Final adversarial
review has zero remaining findings. A nested test-helper ternary was simplified,
the old-link scan now handles locale interpolation, and generated CSV downloads
are ignored. No tests were removed or weakened; no packages were added.

| Requirement | Retained coverage | Implementation |
| --- | --- | --- |
| R1 | cycleProposals.test.tsx, proposalDetailPage.test.js, cycle-list.cy.ts, proposalDetailHonestError.cy.ts | 99b8b722 |
| R2 | proposalRoutes.test.ts, Proposals/routes.cy.ts, old-bookmark detail journey | 99b8b722, 91a2d3aa |
| R3 | static old-link guard, ProposalCard.test.tsx, route filesystem and shell inventories | 99b8b722, 492fdbb3 |
| R4 | proposalPlaceholders.test.tsx (18 locale/page combinations), Proposals/routes.cy.ts (12 viewport/theme renders and HTTP route matrix) | 91a2d3aa |
| R5 | proposalMetadata.test.ts, Proposals/routes.cy.ts (raw HTTP canonical/status checks) | 99b8b722, 91a2d3aa |

Evidence is saved in [local verification bundle](https://qm.2lovelaces.io/files?file=20ff5bc1e6574c1c85d3b7d41a827fc6).
Representative rendered review inspected the On chain 375/light,
MBOs & Groups 1280/dark and Cardano Entities 375/dark captures: hierarchy,
spacing, readable sentences, visible focused home actions and unclipped shared
shell agree with the reused ComingLater presentation. Exact current Penpot
pixel parity and native assistive-technology acceptance remain unverified.
