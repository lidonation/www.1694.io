# #294 — responsive directory list

Target: `release/2.0.0`. Scope is the list, not the adjacent copy-feedback,
loading-state, return-navigation or 1536px feature tickets.

## Requirements and slices

- R1: Six semantic table columns from 1024px, three from 768px, cards below;
  no horizontal scrolling; 68px desktop and 92px tablet minimum row heights.
- R2: Name first, script preserved, missing-name text, 13/5 ID abbreviation,
  40px image/initials/dash fallback, separate copy control with existing toast.
- R3: Mark-and-word status badges; inactive plus retired when included; scripted badge.
- R4: Mono right-aligned figures, exact ADA values on hover/focus/AT, signed
  live-stake change below, no change when it rounds to zero; votes column.
- R5: Automatic-option theme, mark, explanation, badge, no ID/copy, votes dash.
- R6: Stable locale-prefixed profile anchors in server HTML, keyboard/new-tab
  navigation without a click-handler/bootstrap hop or saved-tab dependency.
- R7: Four desktop heading buttons update API/URL sort and order, reset page,
  preserve other parameters, expose one `aria-sort` and decorative arrow.
- R8: Shared pagination with responsive page summary/numbers; preserve URL
  filters/sort, focus result count and scroll list rather than window after paging.
- R9: Existing loading, empty and error behavior remains usable.

Build shared optional presentation contracts first, then identity/figures/list
(R1–R6/R9), then URL controls (R7–R8), then production HTTP/browser verification.

## Sources and decisions

Read #294 and all comments; linked issues/specification context; repository
README, CONTRIBUTING, AGENTS, CLAUDE, release stack decisions, UI specification
03 (shared table/pagination) and 05 (identity, list width, pages), existing Table,
Badge, Pagination, list-page, query and toolbar patterns and CI configuration.
The referenced `.claude/docs/project-constitution.md` is absent on this release.
No nested AGENTS/CLAUDE files or external project plan found in bounded discovery.
The Penpot API request for the specified file timed out: board parity is unverified.
Written ticket/spec rules and existing semantic tokens govern this implementation.

The newer SEO directive takes precedence over last-tab restoration: links always
address the stable public profile. Client-only storage must not alter their href.
The shared Table/Pagination extensions are optional; existing callers retain their
presentation. Explicit viewport breakpoints and API-driven sorting take precedence
over the generic guidance's container-query/scrolling/client-sort recipes.
New non-English copy is draft translation, pending #299 community review.
Metadata pictures load through `GET /dreps/media`, like every other DRep
avatar, so visitors' browsers never contact a DRep-chosen host.

## Verification

Verified locally on release target `8a80d0454` and rebased onto `1cf900ad2`
(CI/changelog-only target update; identical frontend tree), Node 26.13.1 and pnpm 12.21.0:

- Formatting, lint and application/Cypress type checks pass. Existing lint
  warnings outside the changed files remain; changed files have no warnings.
- Full frontend suite: 141 files, 1,080 tests, all passing. Initial runs used six
  Vitest workers; final integration used four to limit contention with builds.
- Production build plus script-stripped HTTP checks and 35 Cypress tests pass.
  The HTTP checks extract stable locale-prefixed anchors for every fixture row
  and card, with no `/dreps/id/` bootstrap address. Modified clicks are left to
  the browser; the test suppresses only Electron's native tab creation.
- Browser matrix: 320, 375, 767, 768, 800, 1023, 1024 and 1280px, light and dark.
  Checks cover visible columns/cards, full numeric widths, page-level overflow,
  two-line card-name bounds, sorting, toolbar synchronization, page focus and
  exact amounts on real keyboard focus and mouse hover.
- Rendered review inspected phone, tablet and desktop screenshots. It found and
  corrected a `block`/`line-clamp-2` conflict; a height-bound assertion retains
  that regression. Names include synthetic long mixed-script content, not a
  claim to have tested the longest live directory entries.
- Accessibility: retained shared Table/Pagination tests, listing axe checks,
  text/mark status and exact-value names, native links and result-count focus.
  This does not replace a human screen-reader pass.
- Inline adversarial review covered all 19 changed files (including the test
  file OCR excluded by default). OCR 1.13.13 project rules were applied. Zero
  unresolved code findings after fixes. No external reviewer or review comment.
- Hosted GitNexus could not resolve the shared UI symbols/worktree, so a fresh
  isolated local index was built. Table impact: CRITICAL, four direct callers
  (About DReps, CIP markdown, gallery, directory); Pagination impact: HIGH, two
  direct callers (gallery, directory). All extensions default off, existing
  shared tests pass, and the browser checks the informational Table defaults.
  Change detection shows the expected directory/shared presentation flows.

**Outstanding verification/decisions:** Penpot parity (API timed out), community
translation review (#299), longest-live-name sampling and real screen-reader
acceptance remain manual. No native work-item Status widget exists on this host;
its board uses labels, which this run must not change. The issue stays unchanged.
The project enables auto-closing; use non-closing `Refs #294` only. A separately
created native issue relationship is not claimed: exact host closing-workflow
safety could not be verified from the unavailable documentation endpoint.

Remote CI is **not checked**. Manual release jobs are `app-preview` and
`production`; they are untouched. No CI retry, merge or deployment was performed.
