# Home performance on slow phones

Source: PageSpeed Insights mobile report of 2026-12-28 for `/en`: performance
84, first and largest paint 1.3 s, layout shift 0, speed index 3.6 s, and
**total blocking time 570 ms**. Everything below targets blocking time.

## Causes

1. `src/i18n/errors.ts` imported all of `messages/en.json` for one string, so
   every page shipped the English catalogue (about 110 KiB compressed).
2. Right after the root hydrated, urgent updates changed contexts above the
   whole page. React then hydrates every waiting Suspense boundary at once,
   without pausing. The updates came from the theme subscription, the first
   transaction-handler publish, the epoch requests and the site display answer.
3. The header, footer, timeline, alerts, survey carousel, search requests and
   404 page were evaluated in the same few tasks as the root layout.

## Rules

- A provider in the root layout keeps its context value until the value really
  changes. Updates that can land during hydration use `startTransition` or
  `useDeferredValue`; subscriptions no child needs live in a leaf component.
- Client code never imports a message catalogue. Three older files still do and
  are listed in the guard test with the server-only `proxy.js`; the list only
  gets shorter.
- `ShellHeader`, `ShellFooter` and `HomeActivityEntry` load through
  `next/dynamic` inside Suspense. They stay in the server HTML.
- The page hydrates in parts, so a query the header also reads can be answered
  before a later part hydrates. A query with no answer in the server HTML must
  report "loading" until its part has hydrated, as `useGovernanceSession` and
  `useVerifiedRoles` do. Otherwise React finds a mismatch and redraws that part.
- Code only needed after an action, or for data that arrives later, loads then:
  search requests, the survey carousel and the 404 page's search. The alert
  snackbar loads when the browser is idle, because an alert may report a lost
  connection. Alerts wait in the queue until it has loaded, and a failed load is
  tried again with the next alert. The search shows its loading state while its
  code loads.

## Test cases

| Case | Test |
| --- | --- |
| The missing-message text equals the catalogue's | `i18n/clientCatalogue.test.ts` |
| No new file imports a catalogue | `i18n/clientCatalogue.test.ts` |
| Theme and site display updates do not disturb hydration | `components/hydrationStability.test.tsx` |
| Sign-in reads answered early do not break hydration | `hooks/sessionReadHydration.test.tsx` |
| The light search model list matches the real searches | `lib/globalSearchModels.test.ts` |
| Queued alerts still show one at a time | `hooks/stateWithoutEffects.test.tsx` |
| Alerts sent before the snackbar loads, or together, are all shown | `hooks/notificationLoading.test.tsx` |
| The search shows its loading and error states around its own code | `components/GlobalSearchLoading.test.tsx` |
| Seeded activity is still in the server HTML | `homeActivityServer.test.tsx` |

## Measurements

Lighthouse 13.9.1, mobile, median of 3, CPU slowdown 9 to match the PageSpeed
machine. The new build ran on localhost, production over the network, so the
paint times are not comparable.

| | Score | Blocking time |
| --- | --- | --- |
| Production 2.55 | 73 | 798 ms |
| This change | 91 | 316 ms |

At Lighthouse's default slowdown of 4 this change scores 98 with 16 ms.
PageSpeed must be run again after deployment.
