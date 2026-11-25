# Mobile menu (#258)

Started 2026-11-25T10:29:16Z. Target: release/2.0.0, baseline 813a22cf.
#256 is merged, so no dependency branch merge is needed.

## Requirements and slices

| ID | Contract | Slice |
| --- | --- | --- |
| R1 | Below 1024 px, menu opens a named modal with close, Escape, focus containment/return, scroll lock and navigation dismissal | Dialog |
| R2 | Home with decorative house, DReps, expandable Proposals, Analytics, Pulse, expandable Learn; canonical localized routes and active bar | Navigation |
| R3 | More on 1694.io: secondary MBOs & Groups and Cardano Entities, 44 px targets, no Notes or old proposals URL | Navigation |
| R4 | Language/theme select buttons share existing persistence, recovery and locale routing | Preferences |
| R5 | Signed out: one Connect wallet; signed in: unread notifications, address/Connected/network, account entries, Sign out / switch wallet | Account |
| R6 | Elsewhere: GovTool, Cardano, Intersect; 375/768 and German fit, both themes, accessibility | Verification |

## Sources and decisions

- Ticket #258, all notes (system-only), linked #256, #281, #325; related #257,
  #245 and #367. The ticket and current spec override older flat-row wording.
- Root AGENTS.md, CLAUDE.md, README.md, CONTRIBUTING.md, frontend README,
  docs/specs/07-release2-stack-decisions.md, ui-ux/03 and ui-ux/04; header-navigation.md.
- Referenced .claude/docs/project-constitution.md and .claude/docs/specs do not
  exist in this checkout. No additional applicable local guidance was found.
- Installed UI SDK beta.10 skill, React index, dialog, accordion and select docs.
  Use SDK behavior, not custom role widgets or MUI. Vitest supersedes ticket Jest.
- Penpot file 567e025f-9099-812e-8008-f346ae1e37b3, revision 1935, page 07 Shell,
  boards eb2b67a5-80bf-428e-aa03-564fc374cfb8 and c82dfce7-16bc-4401-9ff3-aaf80aabf194.
  Read-only API inspection: signed-out 375x947 and signed-in 375x1161 menus,
  16 px side insets; header 72 px; primary rows 48 px, child indentation 20 px,
  secondary rows 44 px. Signed-out Learn is expanded; signed-in Proposals is
  expanded. The build opens the current group, with Learn open on home.
- SDK Dialog owns modal focus, Escape and page locking; inner content scrolls.
  On navigation, including the already-current link, close immediately. Widening
  to desktop closes the modal rather than leaving a hidden focus trap.
- Destination pages/redirects stay with #260 and the respective page tickets.
  Canonical links must not fall back to the old /proposals URL.
- #281 owns richer ownership/provider variants and multi-profile selection.
  #325 owns the Preferences dialog and its entry; do not invent a dead control.
- Graph impact: Header HIGH, four indexed layout callers; index still reflects
  the pre-AppShell structure. Current source has one AppShell caller. SliderMenu
  is mounted only by Header. Recheck changed flows before each commit.

## Verification

Local implementation verified. Final command results and traceability are below;
remote CI is not checked. No remote writes are authorized yet.

### Integration detail

The mobile menu renders its own SDK notification subdialog from the existing
query cache. It does not nest the legacy MUI popup inside an SDK focus trap.
Notification messages are plain text (not untrusted rendered HTML). The mobile
reader has loading, empty and retry states; #257 still owns the desktop redesign
and notification read/unread actions. Its query hook now also exposes `isError`
without changing existing callers.

For a single known claimed profile, mobile owner links reuse the existing profile,
edit initialization and new-note routes. A connected non-owner sees the voter
page and a link to choose a DRep to claim from the list, never owner entries.
Multi-profile selection and richer provider state remain #281. Login files use
Sign out; wallet sessions use Sign out / switch wallet. Rejected sign-out stays
open with an error and can be retried. No authentication or authorization changed.

GitNexus's connector indexes a remote canonical checkout, not this clone. Its
`detect_changes(worktree=...)` rejects this path. Therefore its zero-change result
is not local verification; local diff/call-site review substitutes, with that
limitation reported. No graph index or remote checkout was modified.

### Browser method and coverage

Production Cypress uses the fixture backend (8258) and local frontend (3258).
The mobile spec navigates every canonical row at 375/768, checks German in both
themes, uses native `cy.press(Tab)` for focus containment and a Chromium wheel
event at the scroll boundary. It asserts unique hydrated dialog triggers before
acting. A second local Playwright check presses Enter/Space/Escape/Shift+Tab,
verifies focus return and scroll lock, and captures the actual production menu.

Signed-in integration was also rendered locally in a disposable Vite fixture
using the real menu and SDK components, a claimed profile and unread notification,
with only wallet/router/query hooks mocked. At 375 and 768 it verified nested
notification focus containment/return, four owner links, sign-out dismissal, no
horizontal overflow and the danger role on sign-out. This is not a real-wallet,
server-authorization, native-language, or exact-font visual approval. The fixture
and its server were removed after verification. Durable session/query contracts
remain in SliderMenu.test.tsx; real-wallet browser specs keep their existing
quarantine under #287.

Two deliberate mutations were caught by retained tests: removing aria-current
and bypassing disconnectWallet. Both mutations were restored before final checks.

### Final local verification

- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test:icons-bundle`,
  `pnpm build`: exit 0. Lint retains 346 existing warnings, no errors.
- `pnpm test --maxWorkers=6`: 500 passing tests, including 18 mobile menu tests.
- Complete active Cypress inventory: 13 specs, 100 passing tests. Existing
  NewNote and real-wallet quarantines are unchanged, not claimed as passing.
- Native Chromium: Enter, Space, Escape, Close, 30 forward/backward Tab steps
  and scroll locking at 375/768 in both themes. Secondary text contrast is
  above 4.5:1 in both measured themes. No real screen-reader or Safari claim.
- Two deliberate regression mutations caught; restored before verification.
- Whole-diff inline lido-pr review: 19 files, no skipped files. OCR v1.13.13
  supplied repository-specific rules. Fixed DRep profile active-state coverage,
  render-time state changes and centralized account/external destinations.
- Target refreshed read-only: still 813a22cf. No dependency merge needed.

| Requirement | Retained evidence | Implementation |
| --- | --- | --- |
| R1 | SliderMenu.test.tsx; MobileMenu/mobileMenu.cy.ts | bf424320, 983bb604, c29a16e9 and review corrections |
| R2 | SliderMenu.test.tsx; mobileMenu.cy.ts; drepNavList.cy.ts | bf424320, c29a16e9 and review corrections |
| R3 | SliderMenu.test.tsx; mobileMenu.cy.ts | bf424320, c29a16e9 |
| R4 | SliderMenu.test.tsx; Header.test.tsx; mobileMenu.cy.ts | bf424320, c29a16e9 |
| R5 | SliderMenu.test.tsx; authenticated fixture browser check | 983bb604 and review corrections |
| R6 | mobileMenu.cy.ts; Header/header.cy.ts; native checks | bf424320, c29a16e9 and review corrections |

### Remaining scope and delivery

The drawn Preferences entry and dialog remain with #325; multi-profile selection
remains #281. Canonical destination pages remain their own build tickets; testing
navigation here does not claim those pages are implemented. Non-English additions
are working translations, not community-approved copy. The desktop wallet and
notification redesign remains #257. These are explicit boundaries, not a claim
that the complete 2.0 shell is shipped.

Push/MR creation approval was requested and not received in this run. Therefore
all commits are local, no MR exists, native issue association is unverified,
issue status is unchanged and no time is logged (no surviving remote MR yet).
No CI or deployment job was started manually. Conditional manual jobs in the CI
file are app-preview (DEPLOY_WEBSITE=true) and production (main only); a release
operator must select the appropriate deployment workflow. No new env vars or
migration are required. No merge, deployment or issue-closing action occurred.

## MR review follow-up (25 November 2026)

The implementation delivery snapshot above is historical. The feature is now
pushed in [MR !594](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/594).
The review found that unbroken notification titles overflowed the narrow reader.
The title now uses the same `wrap-anywhere` utility as the message. A retained
SliderMenu test fails without that utility.

Reproduction: render MobileMenuNotifications with a 180-character unbroken title
and open its dialog at 375 px. Before the correction the title's scrollWidth was
2080 px against a clientWidth of 301 px. Verify scrollWidth equals clientWidth
afterward at 375 and 768 px, in both themes. The local browser fixture used the
real component, SDK Modal, translation provider and global styles, with only
wallet, query and navigation dependencies stubbed. It is not a real-wallet or
backend integration test. No new environment variable or migration is needed.
