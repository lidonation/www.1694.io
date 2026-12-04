# Pulse small-delegation bundles (#550)

The Pulse entry uses `TimelineDelegationBundle` with an optional site-wide summary. The profile Timeline keeps its joined/left/net summary, ten-at-a-time magnitude order and focus-return behavior. Both variants use ui-sdk Collapsible and the same trigger, member list and collapse control.

## Contract

- One group per UTC day. The origin is Delegations, on chain; the date is the UTC calendar day, not the reader's timezone. Older group payloads without `day` derive it from their timestamp.
- The title uses the feed count, the floor imports `HOME_DELEGATION_MIN_ADA` shared with Home, the signed total uses exact lovelace conversion, and the optional `drepCount` is never guessed from a partial member page.
- Opening calls the existing public `misc/activity/groups/:day` route with limit 10, the selected canonical DRep and the returned cursor. No cookies, authorization headers, client cache or action/category parameters go to the member route. Action filters cannot produce groups.
- Each member links to its DRep profile and shows its stake address and signed amount. A missing DRep name shows No name provided and the ID. Loading, failed reads and retry stay inside the entry; later-page failures retain loaded members.
- A session has one request in flight, a ten-second timeout, cancellation on close/unmount/scope change, response validation, ID deduplication and cursor-loop rejection. Closing clears the session, so a reopened list never shows earlier members.
- Show more delegations keeps focus while a page loads. When the last page arrives focus returns to the trigger; a failed page moves it to Try again. Loading and failure text share one always-mounted status region.
- Head updates replace existing summaries even while arrivals are held. They do not add a row or increase the waiting count. The open member list does not depend on the summary count; it stays frozen until closed and reopened. Newly arriving members ahead of the paging cursor are fetched on reopening.

## Verification

Node 26.13.1 and pnpm 12.21.0, frozen lockfile. Full integrated frontend suite: 3,759 passing tests in 401 files; 30 focused bundle/member/feed tests rechecked after review. Format, lint, both TypeScript projects and production build pass; unrelated inherited lint warnings remain. No backend or queue source change.

The native keyboard check and the profile one share `frontend/scripts/native-chrome.mjs`. Run `pnpm test:pulse-delegations-browser` with `CHROME_BIN` pointing to an installed Chromium. The runner uses disposable local HTTP fixtures, not a real chain service. Native CDP Enter/Space keeps focus on the trigger. Cypress covers 375/1280 px, 14 to 15 head updates while open, stable focused-member position within one pixel, unchanged row/waiting count, reopening, paging, a canonical DRep selection and failed-load retry. The core Pulse six journeys and ten filter journeys also pass independently. An initial combined run had two timing failures in the core suite and an invalid-ID fixture in the new suite; the latter now uses the directory's canonical ID. No exceptions or tests were disabled.

Penpot file `1694.io - 30 Pulse (optimized)` revision 58 was read; the two board IDs in the issue are unchanged. Implementation screenshots were inspected at 375 and 1280 px for hierarchy, overflow, the sunken surface, links and visible focus. This is not a pixel-identical comparison with rendered Penpot boards. Native-speaker localization is #552; human screen-reader and Safari acceptance is #553. English copy only here.

Manual release jobs remain `app-preview`, `production`, and optional allow-failure `weblate_screenshots`; none is triggered. Remote CI is not checked. No feature-specific migration, environment variable or release operation.
