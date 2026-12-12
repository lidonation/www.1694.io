# Pulse filters (#549)

Implements [spec 12 section 4](../specs/ui-ux/12-governance-pulse.md#4-filters-and-the-address) on the shared #451 reader. Target: `release/2.0.0`. No deployment or live/native acceptance claim.

## Consumer contract

- The Timeline and Pulse render one `TimelineShowFilters` component and share `pulseCategoryUrl` for category/position changes. Timeline keeps its existing last-chip reset-to-all behavior; Pulse refuses the last deselection and announces why. No second Show group is maintained.
- `type`, `drep`, `action` and `category` describe the effective query. Every user filter change removes `at`, discards old pages and held arrivals, returns to the page top, and uses the existing polite page announcer. A repeated choice also returns to latest; an old server seed is never reused after a change.
- Type/action restrict categories to votes. Delegations and Notes remain visible, off, focusable and `aria-disabled`, with the exact explanatory sentence as their description. Removing the last action-related filter restores all kinds; explicit category-only views remain supported.
- Public suggestions use `dreps?s=...` and `proposals?query=...`, bounded to ten displayed matches from each endpoint. Reads are anonymous, uncached, abortable, timeout-bounded and schema-checked. Retired DReps are included because Pulse contains historical activity. Existing ID helpers accept supported DRep/action aliases; requests carry the canonical stored ID returned by the API.
- URL identities are resolved only against their own endpoint and must match exactly, allowing equivalent supported IDs. Unknown identities are ignored, never substituted with a fuzzy search hit. Invalid categories/types are ignored. If identity lookup is unavailable during server opening, retain the requested ID and its removable chip rather than broadening the feed without evidence that it is unknown.
- A new selection in the combined field replaces the opposite identity. Choosing a DRep preserves independently selected Show categories; replacing an action releases its forced votes-only category when no type remains. A shared URL containing both `drep` and `action` still applies their intersection. Unmatched text or a failed search changes neither the address nor the current filters. Superseded searches cannot publish results or an obsolete no-match announcement.
- Filter writes use the Timeline's external `replaceState(null, ...)` pattern so Next updates its search-parameter state; scroll-only `at` replacements intentionally retain router state. Browser readiness is marked only after `useIsClient` reports hydration. Theme tests set the app's saved preference before boot and assert the resulting theme before both axe and capture.
- The same resolved filter object reaches initial/older/newer reads and `misc/activity/head`. Scroll-position URL updates preserve it. Whole-epoch figure cards remain independent work (#555).
- Below 768px the two extra controls are in the closed More filters disclosure, with their active count. The desktop panel is present in server HTML to avoid hydration reflow; CSS keeps the narrow panel visually closed until the media-query subscription hydrates it. Long identity chip text truncates within 24ch below 768px; the full accessible removal name and the removal icon remain available.
- Clear all filters is shared by the controls and filtered empty state. It removes the recognized filter and position parameters, preserves unrelated query parameters, resets to latest and focuses Votes. Removing a chip also recovers focus to the Show controls. Other filter changes restore the originating control when present.

## Scope and evidence

English strings live in `messages/en.json`; five other locales remain #552. Real Safari/screen-reader acceptance remains #553. Fixture browser results do not prove live-data behavior or exact Penpot pixel parity. The checked-in `pulse-boards.json` identifies the linked filtered/no-results boards, and the token system and shared controls govern implementation.

Retained tests:

- `PulseFilters.test.tsx`: last-kind guard, disabled descriptions, anonymous search feedback, selection wiring, stale-search cancellation, failure recovery, agent operation and axe.
- `pulseFilterSelection.test.ts`: request shapes, exact URL resolution, unknown IDs, aliases, unavailable lookup, raw kind preservation and shared address mutation.
- `PulseFeed.test.tsx`: category changes discard the anchor and stale seed, latest requests, filtered empty state and Clear all focus recovery, alongside the #451 reader regressions.
- `cypress/dev/pulseFilters.cy.ts`: keyboard action choice, URL reload, scoped feed/head, unmatched and unknown state, empty recovery, 375/768/1280 light/dark, mobile disclosure count, chip truncation and axe.
- `cypress/dev/pulse.cy.ts` and `scripts/test-timeline-browser.mjs`: existing paging/geometry/live/Timeline regression journeys.

Run `pnpm test:pulse-browser` for both Pulse specs. `PULSE_BROWSER_SPEC=cypress/dev/pulseFilters.cy.ts pnpm test:pulse-browser` is a focused diagnostic, not a substitute for the full check. Browser errors are logged by the fixture and remain fatal; nothing suppresses uncaught application exceptions.

Two deliberate mutation checks disconnected Clear all and retained an unknown identity; the retained tests rejected both mutations, then original source was restored. Disposable PostgreSQL and Redis support SQL/application verification; they are not shared development data.

Manual release jobs remain `app-preview`, `production` and optional `weblate_screenshots`. No new migrations, environment variables, secrets, feature flags or release-specific manual step is introduced.
