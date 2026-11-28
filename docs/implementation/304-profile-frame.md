# Profile frame (#304)

Target: `release/2.0.0`. Implements the frame in [spec 06](../specs/ui-ux/06-profiles-and-metadata.md), sections 3, 10 and 16.4, and the SEO directive on [#304](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/304). Page content stays with UI Build 7.5 (#305) and 7.8 (#308).

## Contracts

- `profileTabs` is the one list of destinations: Profile, Timeline, Votes, Delegators, Notes, in that order. `profileTabsFor` gives an automatic option (Always abstain, Always no confidence) Profile, Timeline and Delegators. `profileTabPath` builds the locale-free address; the Profile tab is the bare profile.
- The address alone decides the tab. `DrepTabGroup`, `useDRepNavigator` and `getDrepLastTabKey` are deleted, nothing writes `DREP_LAST_TAB_<id>`, and `clearLegacyDrepTabKeys` removes old keys when the app loads.
- `[drepid]/layout.tsx` is a server component. It resolves the public record with `getPublicDRep` (no cookie or authorization header, uncached, five-second limit, redirects refused) and hands it to the client `ProfileFrame`. Only the API's 404 means an unknown DRep. When the API cannot be reached the frame looks the record up again in the browser, so a failed request is never shown as unknown.
- `ProfileFrame` renders the breadcrumb (Home / DReps / name), Back to DReps, the name as the page's only `h1`, `ProfileNav`, and the tab's content in a `section` named by an `h2` that is in the accessibility tree and not drawn. The name is the published name, the automatic option's label, or the shortened ID.
- `ProfileNav` is a `nav` of links with `aria-current="page"`. The ui-sdk Tabs keep `role="tab"` when rendered as links ([its Links section](../../frontend/node_modules/@ui-sdk/react/docs/components/tabs.md)), which is wrong for separate pages, so the links are a plain list styled like the Tabs component. Below 768 px the list is replaced by the shared `Menu` as a labelled section selector with the same entries.
- `readDirectoryReturn` returns the list address this tab left, from session storage, or the plain directory. A stored value that is not a `/dreps/list` address is ignored. `rememberDirectoryReturn` is the write side for UI Build 6.10 (#298); nothing calls it yet, so today the link goes to the plain directory.
- `profileTabMetadata` gives each tab a title (`<name> – <tab> | 1694.io`) and a canonical built from the record's own ID. Profile, Timeline, Votes and Delegators are indexable. A canonical carries no query, so a Delegators page or sort order points at the bare tab. Notes, and any profile the server could not confirm, are `noindex`.
- A direct request for an unknown DRep answers HTTP 404 with the unknown-DRep page. A layout under `loading.tsx` streams and a streamed response is always 200, and the self-hosted server ignores a status the proxy sets on a rewrite. So the proxy looks the record up and, only when the API says 404, rewrites the request to `app/unknown-drep/[locale]/[drepid]`, a statically generated route with the same locale layout and no loading boundary above it, whose `notFound()` keeps the status, as `[...rest]` does. The proxy marks that answer `private, no-store`, because the ID may be registered later. In-app navigation (the `rsc` header) skips the lookup and gets the same page from the layout. The proxy also redirects the Votes and Notes addresses of an automatic option to its Profile tab.
- `/dreps/[drepid]/notes` is a placeholder until UI Build 9.8 (#345): the embedded form of `ComingLater` with a "Coming soon" badge, the heading Notes and one sentence. It requests no notes and shows no count.

## Boundaries

- The owner side bar (`DRepProfileBar`) stays in the frame. The ticket removes it only once UI Build 7.7 (#307) is ready to merge, and it is not: removing it now would leave owners without a way to edit. It renders in the browser after the ownership check, so it is never in the shared HTML.
- The old profile card no longer draws the DRep's name, which the frame now shows once. The rest of the card, and the Timeline, Votes and Delegators content, are unchanged and keep their existing headings until their own tickets.
- Scroll and focus restoration in the directory, and recording the list address when a row is opened, belong to #298.
- A direct request for a profile asks the API for the record twice: once in the proxy for the status and once in the layout for the content. The proxy cannot hand a response body to the layout. The proxy's lookup is limited to two seconds; when it does not answer, the page is served as before and looks the record up itself.
- Each unknown ID asked for directly leaves one statically generated 404 page in the server's cache, as any unknown address already does through `[...rest]`. The static shell is filled in by the browser, so a script-free reader of an unknown DRep gets the status, the title and `noindex`, and the page's text once scripts run.
- The ancestor loading boundaries remain. Next streams the completed frame beside the loading fallback, so the raw HTML holds the fallback's `h1` and the frame's until scripts place the frame. The HTTP check scopes its heading assertion to the frame; the browser check verifies one `h1`.
- New strings are in all six catalogs under `profileFrame`. The badge text and the Notes sentence are the ticket's proposed wording; the five translations are draft copy pending community review, as in #299.

## Verification

```sh
pnpm --dir frontend format
pnpm --dir frontend lint
pnpm --dir frontend typecheck
pnpm --dir frontend test
pnpm --dir frontend test:profile-browser
```

`test:profile-browser` builds the production app against a local fixture API, then:

1. Reads each tab with a script-free GET and checks the status, title, canonical, robots, the `h1`, the undrawn `h2`, the five links and `aria-current`; the German labels; the query-free Delegators canonical; HTTP 404 on all five tabs of an unknown DRep for a crawler and a browser user agent; 200 and `noindex` for a failed lookup; the 307 from an automatic option's Votes and Notes; its three links; that nothing asked the API for notes; and that the server sent no credentials.
2. Runs `cypress/fixturesBrowser/profileFrame.cy.ts`: the address decides the tab despite a stored `DREP_LAST_TAB_<id>` key, which is cleared; Notes opens the coming-soon page inside the frame with the link marked current, no notes request, no count and `noindex`, and the section selector reaches it at 375 px; Back to DReps and the breadcrumb use the stored list address or the plain directory; a failed lookup shows "could not load" with the navigation usable and Try again recovers; an unknown DRep is a 404 page; an automatic option has three entries; and the frame fits 375, 768 and 1280 px in light and dark.

Manual checks from the ticket: open a `/votes` link in a private window; use the browser's Back button from Delegators to a voter page and back.
