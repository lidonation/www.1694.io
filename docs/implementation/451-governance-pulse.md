# Governance Pulse feed (#451)

Implemented for review on `release/2.0.0`. No deployment or live/native acceptance claim.

## Reader contract

- The public first page is fetched on the server, without cookies, authorization or shared caching. A valid `at` cursor opens inclusively; malformed or incompatible anchors fall back to latest. An unavailable server read leaves a client retry, not a fabricated empty page.
- Requests carry 24 rows and `groupSmallDelegations=true`. Category, action, type and DRep parameters survive address updates and use the API's matching scope. Filters themselves remain #549.
- `IntersectionObserver` watches both ends. Each direction has its own flight lock. Null cursors stop, errors retain entries and require explicit retry. No speculative multi-page fetching.
- Prepending saves and restores the first visible entry's pixel position with native scroll anchoring disabled. Existing focus is retained. The visible row updates `at` through `replaceState`, not history pushes. Epoch links have shareable addresses; ordinary clicks restore the loaded position and focus without same-route seed reuse.
- One sticky shared epoch group and one labelled feed per epoch. Pages extending an epoch merge into the existing group. Counts and dates use the whole-epoch API summaries, not loaded row counts when summaries exist.
- Live head reads run every 15 seconds while the document is visible. Below the first entry, or while paused, rows and changed visible delegation groups are held. One count control replaces Back to latest when arrivals exist. Changed groups outside the loaded slice are not inserted.
- Refresh/back-to-latest invalidates superseded requests. Repeated head failures retain entries and suppress Current epoch. The displayed update time is the last successful feed read, not independent proof of indexer freshness.
- Pause stops automatic paging and insertion; explicit load/retry remains usable. Skip pauses and focuses the footer. A pending response cannot move a focused footer off-screen.
- Small delegations show the group title and ADA total. Member expansion remains #550. New epoch announcements use a polite live region; reduced motion removes the arrival outline animation.

## Release policy and measurements

After 240 active row bodies, release distant bodies into measured-height, aria-hidden spacer blocks. Retain the focused body even outside the window. Keep descriptors and heights so scrolling back restores content without refetching or changing the total document height.

The 600-row deterministic browser fixture loads twenty older pages (504 loaded row descriptors). At the final reading position, at most 240 row bodies remain mounted; one focused out-of-window body may additionally remain. Spacer blocks and epoch headers remain in the document. This bounds expensive entry content, not all DOM nodes or the in-memory history. New bodies can exist briefly while their height is measured before release.

`pnpm test:pulse-browser` verifies cursor progression, unique entries and epoch merging, stable focused-row geometry after release, prepending without native anchoring, held arrivals, retry/skip, and reflow at 375/768/1536 in both themes. It asserts actual reduced-motion media emulation. SSR is independently checked with scripts removed. This is a repeatable content/geometry invariant, not a frame-rate benchmark or a live-data performance claim.

## Upstream limitation

`misc/activity` supplies an epoch count but no absolute row ordinal or newer-row total for an arbitrary `at` slice. For the first partially loaded epoch (`prevCursor` present), omit `aria-posinset` rather than announce an invented index. `aria-setsize` still uses the epoch summary. Complete-from-top epoch slices have their known ordinal. Full absolute-position semantics remain blocked on an API extension; an anchored page uses Back to latest until actual head arrivals supply a count.

## Shared components and follow-ups

`useEndlessPaging` is shared with the DRep Timeline. Existing list rendering remains the default; Pulse opts into article bodies and per-epoch feeds. English strings are added only in `messages/en.json`; #552 owns the other languages. Reading Pulse is a sticky side card from 1024px and a closed disclosure below. Space remains for #555's epoch-figure cards.

The bar hides the explanatory state sentence below 768px to reduce the known 375px height problem. The count control still floats over content below 768px as designed; its remaining overlap is a recorded design limitation. Safari and real screen-reader acceptance remain #553. Penpot visual parity and live network behaviour are not claimed from fixture captures.

## Verification

Use Node 26.13.1 and pnpm 12.21.0 with frozen lockfiles. Run frontend format/lint, both TypeScript projects, full Vitest, production build, `test:pulse-browser` and the existing `scripts/test-timeline-browser.mjs`. Full backend and queue checks use independent disposable PostgreSQL databases and Redis; never point the SQL tests at shared or live infrastructure. Tests run with at most eight workers in total; database-backed E2E is serialized to avoid fixture DDL interference.

Manual release jobs are `app-preview`, `production` and the optional `weblate_screenshots`. They are not triggered here. Routine release deployment is shared across features; no per-feature migration, environment variable, secret or Helm change is introduced.
