# Global Notes first-page reader (#408)

Target: `release/2.0.0`, baseline `219640f427b89f3d214b218ffa74ec90fb133b4c`.
No merge, deployment, migration, new environment variable or footer activation.

## Requirements and retained checks

| ID  | Contract                                                                                                                                                                         | Evidence                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| R1  | Global shell, one Notes h1, exact source/reader copy; six-language UI; no profile frame/sidebar/figures/search/filter/sort                                                       | `GlobalNotesPage.test.tsx`, catalog-wide guards; `test-global-notes-browser.mjs` and `globalNotes.cy.ts` |
| R2  | Reuse shared card; linked author name/ID fallback plus identifier; author/profile and note routes; shared badges, clamps, tags and private explanation; no management            | `GlobalNotesPage.test.tsx`, existing `ProfileNotesTab.test.tsx`, `globalNotes.cy.ts`                     |
| R3  | First ten and readable count; skeleton without invented total; exact empty/error copy and first-page retry                                                                       | `globalNotesRequest.test.ts`, `GlobalNotesPage.test.tsx`, browser state recovery                         |
| R4  | Write only for a signed-in, confirmed claimed owner; checking/unavailable hides it                                                                                               | `GlobalNotesPage.test.tsx`; existing ownership-hook and profile stability tests                          |
| R5  | 375/768/1280/1536, both themes, shell gutters, 852/1092 reading widths, 534 cards/24 gap at wide desktop; equal outer rows and DOM reading order; no nested/horizontal scrolling | `globalNotes.cy.ts`, shared profile-card regression tests                                                |
| R6  | Anonymous HTML includes public excerpt/author/date and excludes restricted payloads; cookie-free uncached server fetch; localized metadata/canonical                             | `globalNotesRequest.test.ts`, raw-HTML assertions in `test-global-notes-browser.mjs`                     |

Tests were run red before implementation. Existing profile-card rendering stays opt-in unchanged; the global variant adds an author header and equal-row sizing. The global Read note link includes its note title for assistive-technology link lists. API ordering and readable-only authorization/counts stay owned by #407/#338; the client neither sends wallet identity as permission input nor requests global statistics. No new parser dependency or N+1 author resolver. Chromium renders were inspected for mobile dark and wide light hierarchy, wrapping and action alignment; full baseline parity and human language approval remain #410.

## Decisions and sources

- Read #408, every note, linked #345/#407/#392/#409, merged design MR !588 and its notes, spec 08 section 3.1 and adjacent evidence inventory (Penpot revision 1856). The ticket selects its baseline and authorizes implementation despite the historical design hold. This does **not** approve the design.
- Read root AGENTS/CLAUDE/README/CONTRIBUTING, frontend README, release stack spec 07, shell/tokens, current note/profile/ownership/session patterns, installed ui-sdk behavior/testing docs and CI configuration. Referenced `.claude/docs/project-constitution.md`, `.claude/docs/specs` and `.spec` are absent in the isolated checkout; tracked specifications supply the contract.
- Shared GitNexus index lacked recent symbols; indexed this checkout locally with pinned 1.6.12. FTS unavailable; structural impact analysis plus direct caller checks were used. `NoteListCard` is low risk with profile-list callers; Next/JSX dispatch requires direct verification beyond graph edges. Before each commit, changed-flow analysis covers the expected Notes/profile-card boundary. A refreshed symbol query for the new view returned a malformed critical-risk result attributing unrelated backend/indexer flows to a frontend function; the file-level query and direct caller search narrow the actual boundary to the global route and view tests. The warning was disclosed rather than treated as reliable graph evidence.
- Missing display name falls back to the canonical DRep ID. Null/empty canonical author IDs are permitted by the upstream legacy-data contract but cannot form a working profile route; the list read fails visibly and retryably instead of inventing a numeric route or a misleading partial count. No handle is required.
- Public summaries only are sent to the server-rendered component. Signed-in reads stay browser-only. No personalized HTML is put in Next's route cache. Canonical is `SITE_ORIGIN/{locale}/dreps/notes`, independent of wallet and incidental queries. Full page-address/restoration work remains #409.
- Anonymous readers keep the server-rendered first page; the browser reads page 1 again only when the server read failed, on retry, or when a session starts. A transient browser failure therefore cannot replace valid public HTML with an error state (review fix, 2 December 2026).
- First page only, no load-more control in this ticket. #409 owns paging/session/delegation lifecycle and return context; #410 owns activation, remaining native-viewer execution, final visual parity and human linguistic approval. Do not equate implementation test passes with those release approvals.

## Verification

Node 26.13.1 and pnpm 12.21.0; frozen-lockfile install, at most six Vitest workers. The browser harness owns loopback fixture API and Next processes and tears down only those. No real chain/provider or remote wallet is needed.

- Frontend formatting, lint and typecheck run locally. Existing unrelated lint warnings are retained; changed files have no warnings.
- Complete frontend unit suite: 2,816 tests in 293 files pass on the final implementation, including existing profile-card and ownership stability coverage.
- Production build passes, including TypeScript and static generation.
- Browser/SSR: all ten dedicated Cypress checks pass in Chromium 158, including four widths in both themes, equal rows/order, no horizontal/nested scrolling, axe serious/critical scans, error/retry/empty recovery, localized links and sign-in/Escape/focus return. Cookie-free public HTML, canonical metadata and ten-card source content pass in all six locales; a restricted upstream response contributes neither its title nor total. Native Enter activation was additionally exercised with Playwright against the same running page. This limited execution is not a WCAG or final design-parity certification.

```sh
pnpm --dir frontend format
pnpm --dir frontend lint
pnpm --dir frontend typecheck
pnpm --dir frontend test --maxWorkers=6
pnpm --dir frontend build
pnpm --dir frontend test:global-notes-browser
```

Remote CI: not checked; no jobs manually triggered, retried, approved or watched.
Human release work: shared `app-preview`, `production` after promotion, and the release's `weblate_screenshots` language-review workflow. These are shared release operations, not billed again per ticket. No indexer operation is required. Native prototype journeys and human linguistic/design acceptance remain #410.

The dedicated browser spec lives under `frontend/cypress/fixturesBrowser/globalNotes.cy.ts`, following the profile locale fixture convention. Run it through `test:global-notes-browser`, whose loopback server supplies SSR and controlled failure states; it does not depend on fixture-control endpoints in the generic browser CI backend. It is not quarantined and no existing suite was disabled.
