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

## Verification

Pending implementation. Native issue association must not use closing keywords.
No remote CI retry, manual job, merge or deployment is authorized by this work.
