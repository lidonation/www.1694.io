# Home activity Timeline contract (#450)

Target: `release/2.0.0`. Sources: issue #450 and its translation amendment;
UI/UX spec 03 §5.4 and spec 07 §19; existing #329 entry components and #449
activity types. No new endpoint, paging, filter, bundle, private data or mutation.

## Requirements and slices

- R1: Latest seven public items, ₳500 delegation floor, API order within epochs;
  newest epoch first, chain-only current marker, no count or pagination.
- R2: Reuse TimelineEpochGroup and TimelineEntry, rail, h2/h3/h4 hierarchy,
  all entry dates/times and contextual action links. Missing optional data
  produces no empty preview/status; no delegation origin context on Home.
- R3: Every attributed entry has a 44px DRep link, full accessible name,
  no-name fallback and ID, no underline until hover/focus, system focus ring.
- R4: Server-fetch public first page and hydrate the identical query key;
  bounded failures do not break the rest of the home page.
- R5: Three-card loading, sunken retry with heading focus, empty and stale
  states; stale cached data stays visible without a current-epoch claim.
- R6: Shared opaque sticky epoch headers push one another out, focused links
  stay clear, 320px has no horizontal overflow, 1536px side column sticks 24px
  from top, both themes and keyboard/accessibility checks.
- R7: Remove obsolete row CSS and six-language row-only messages; reuse
  Timeline messages; any new messages have six glossary-aware drafts.

Build order: shared presentation + Home adapter (R1–R3/R5/R7), server hydration
(R4), browser integration and responsive verification (R6), final regression.

## Locked interfaces

Home converts each ActivityItem to TimelineApiEntry plus an optional
GovernanceReference for votes. It passes `drep` and `showAllTimes` options to the
shared entry; native Timeline consumers retain their defaults. Missing chain
epoch is unknown, never inferred from item dates. Missing event epoch stays in
an explicitly unknown group; no synthetic epoch number or boundary date.

The server requests the existing public `misc/activity` endpoint with limit 7
and minDelegationAda 500, no forwarded browser headers/cookies, `no-store`, and
a bounded timeout. Success seeds React Query's existing Home cache key; failure
leaves client retry available. No full note or rationale text is added to the
activity response.

## Guidance and limitations

AGENTS.md, CLAUDE.md, CONTRIBUTING.md, frontend README, release-2 stack decisions,
CI definitions and existing Timeline/governance/formatting/query tests consulted.
No `.claude` constitution or `.spec` material is present in this clean checkout
or its bounded parent directory. GitNexus's remote index cannot resolve these
frontend components (its TimelineEntry match is an unrelated backend interface);
use direct caller inspection and regression tests, not a false clean graph claim.
Native association must not auto-close #450; retain non-closing Refs if a safe
relationship cannot be verified. The project has automatic issue closing enabled.
