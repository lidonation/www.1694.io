# Ownership band and DRep registration step

[Work item #280](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/280), targeting `release/2.0.0`.

## Contract

| ID  | Requirement                                                                                                               | Retained coverage                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | One six-state source from the authenticated identity, ownership API and claimed profiles                                  | `useProfileOwnership.test.tsx`, `ownership/identity.test.tsx`                                                                                         |
| R2  | Six-state band; address and account-switch guidance; retry; sign-in without navigating away                               | `ownership/OwnershipBand.test.tsx`, `ownership/consumers.test.tsx`                                                                                    |
| R3  | Profile layout, profile card and claim entry use the same result; never reuse a stale ownership flag                      | `ownership/consumers.test.tsx`, `ownership/profileCard.test.tsx`, `ownership/identity.test.tsx`                                                       |
| R4  | Mounted registration modal names the network, explains the publishing limit, links to GovTool and preserves the form      | `ownership/NotDRepErrorModal.test.tsx`, `ownership/modalMount.test.tsx`                                                                               |
| R5  | Token controls, message catalogs, accessible names, axe checks, responsive layout and production exclusion of the gallery | `ownership/OwnershipBand.test.tsx`, `ownership/NotDRepErrorModal.test.tsx`, `cypress/dev/ownership.cy.ts`, `cypress/e2e/DevPages/devComponents.cy.ts` |

Unit paths above are relative to `frontend/src/tests/`; Cypress paths are relative to `frontend/`.

`useProfileOwnership` returns `visitor`, `checking`, `not-owner`, `owner-unclaimed`, `owner-claimed` or `unavailable`. Cached success is not permission during an ownership refetch, sign-in transition, account switch or sign-out. Claimed-profile failures also fail closed. Identity comes from `useAuth`, not the global wallet mirror or a saved claim flag. Missing usable DRep identity is unavailable, not guessed ownership. Both queries refetch on retry.

The band replaces the old claim-button position. Full profile layout and account-menu changes stay in their own tickets. Existing metadata editing remains behind the same verified claimed-owner state; its duplicate Edit profile link is removed.

Continue, Cancel and Close return to the untouched form when the globally mounted `DREP_ERROR` step opens. They do not submit, bypass the existing registration gate or discard the note draft. The unused old component required callbacks, but its global modal state had no callbacks and it was not mounted. No pre-existing global Continue action existed to resume.

## Sources and scope

- Current root `AGENTS.md`, `CLAUDE.md`, README and contribution guidance; UI SDK beta.10 skill, component index, shared controls and modal tests.
- `docs/specs/07-release2-stack-decisions.md`, `docs/ui-components.md`, `docs/localization.md`, and wallet/ownership spec sections 6-8 and implementation decisions.
- Referenced ownership and registration boards read with Penpot's `get-page` API on 27 November 2026. File `567e025f-9099-812e-8008-f346ae1e37b3`, page `7c27a93d-babd-5bb7-9874-eae83a13726c`; ownership boards `a69e45c8-62d7-5b14-b0e3-bf696dad1187` and `585fa6e4-7767-5a05-ac8d-728c83babf2a`; registration board `5163348c-eda0-50e0-a8b9-ece845a552cd`. These snapshots did not expose a file revision. Wording was read from the actual text nodes, not inferred from board names.
- Applicable shared tokens: raised surface, primary/secondary text, subtle border, large radius, title-sm/body-small type, success badge, warning alert and shared Button/Modal/NetworkLabel. English is added to all six catalogs; translation/community acceptance remains #286.
- `.claude/docs/project-constitution.md`, `.claude/docs/specs/`, and `.spec` were absent in the checkout; no replacement project constitution was invented. The tracked wallet specification and ticket supply the feature contract.
- Modern Web Guidance's dialog guidance was consulted. The project's explicit UI SDK rule and existing shared Modal take precedence over its generic native-dialog recommendation. No second overlay implementation was introduced.

## Permission audit

The existing backend `ReactionsController` and `NotificationsController` carry `JwtAuthGuard`. `CommentsController` has no equivalent controller or method guard on its note-comment write routes. The permission table must not be read as proof that those backend rules are already enforced. This change does not rely on those rows to authorize reactions, comments or notifications, and does not add a permission screen or change their APIs. Server-side authorization is not supplied by this display hook.

## Verification and reproduction

Use Node 26.13.1 and the pinned pnpm 12.21.0. From `frontend/`:

```sh
pnpm install --frozen-lockfile
pnpm format
pnpm lint
pnpm typecheck
pnpm exec vitest run --maxWorkers=4
pnpm build
pnpm test:feedback-browser
```

The last command starts and stops its own loopback Next development server and runs all `cypress/dev/` specs, including ownership. `CYPRESS_BROWSER` can select an installed Chromium executable. The ownership suite stubs the epoch requests, waits for gallery hydration, checks all six states and long-address wrapping, retry, modal Continue/Cancel/Escape and focus return at 375 and 1280 px in light and dark. The gallery is `/en/dev/ownership`; its `page.dev.tsx` is omitted from production routing. Do not mix a production build and a development server in the same `.next` directory.

Local verification: 721 frontend tests; 425 backend tests with four existing integration skips; 93 queue tests. All package builds, type checks and format checks passed. The final frontend suite used four workers with build work serialized; running it alongside a production build had timed out an unchanged CIP-reader test, so no test timeout or assertion was relaxed. Frontend lint passed with existing warnings. Ownership browser suite: four passing cases, no retries configured. A single development-run SyntaxError was not reproduced after clearing this isolated checkout's mixed build cache; it was not suppressed or converted into a passing assertion. The production Cypress exclusion spec passed both requests: the component and ownership galleries return 404. Final review results are recorded in the MR.

Automated axe scans exclude color contrast in jsdom. Browser reflow and focus checks do not constitute a screen-reader acceptance test or independent visual approval. Native-wallet acceptance and interrupted-action resumption remain #287 and #278 respectively. Remote CI and deployment are not triggered or watched by this workflow; `app-preview` and `production` are manual website deployment jobs for a human.
