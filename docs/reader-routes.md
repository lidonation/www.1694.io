# Reader and coming-later routes (#260)

The existing CIP reader now lives at `/learn/cip-1694`. Its client rendering
and content are unchanged; it loads only the CIP discussion comments (the unused
README download was dropped) and its route wrapper exports Next metadata.
`/dreps` is unchanged. Home supplies a minimal localized heading, explanatory
sentence and reader link until its own redesign ticket lands. No content from
the later reader redesign (#266) is introduced here.

## Bookmarks

`src/lib/cip1694/sections.ts` is the shared inventory for the old contents rail
and home's compatibility redirect. Only its eleven IDs redirect. The home-only
`LegacyCipRedirect` checks the initial fragment and subsequent `hashchange`
events, uses locale-aware `router.replace`, and preserves the query string and
section. Encoded IDs are decoded once; malformed encodings, unknown fragments,
`#content` and fragment-free home stay on home. No server redirect can inspect a
fragment. The normal unprefixed locale bootstrap still chooses the language
and retains query and fragment before home applies this compatibility check.

## Placeholders

`ComingLater` owns shared presentation. `getComingLaterProps` supplies localized
copy, the Home/current-page breadcrumbs, warning badge and home action.
`comingLaterMetadata` sets each title and `robots: { index: false, follow: true }`.

| Page | Canonical route |
| --- | --- |
| Analytics | `/analytics` |
| Pulse | `/cardano-governance-pulse` |
| Constitution | `/learn/cardano-governance-constitution` |

All return 200 inside the shared locale shell. `/learn/constitution` was never
shipped and is neither created nor redirected. The existing Learn menu already
uses the canonical Constitution route. There is no Learn index page; breadcrumbs
follow the prototype's Home/current-page trail without adding a dead ancestor.
English is the source; the five new translations are drafts for community review.

The visual source is Penpot revision 1935, page
[`12 Prototype`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=6777a122-d2ec-582c-86e2-35ba65969e18),
boards `bbcde814-1698-577c-9e26-525ccab154cc` (Analytics),
`be5e7896-1be7-53dd-a30a-c89f85d4dbc0` (Pulse) and
`faff53ad-edb3-53ab-b2f8-ae59e6b25ea6` (Constitution).
The subject sentences, left-aligned hierarchy and shared primitives follow those
boards. Prototype-only route annotations and the paragraph about prototype links
are omitted from production copy. This is a route foundation, not the future
Analytics/Pulse/Constitution feature design. Home uses an explicit branded title
(`siteTitle` from `src/lib/brandMetadata.ts`, which also feeds the layout
template) because Next's locale-layout title template does not apply to a page
in the same route segment; child routes use the template normally.

## Verification

From `frontend/`, run `pnpm format`, `pnpm lint`, `pnpm typecheck`,
`pnpm test --maxWorkers=6`, `pnpm build` and `pnpm test:icons-bundle`.
Use `node ci/run-browser-tests.mjs` from the repository root for the full
production suite on a machine with Chrome installed. When only a Chromium binary
is available, build/start with the same documented environment and pass its full
path to `pnpm exec cypress run --browser <executable>`.

`LegacyCipRedirect.test.tsx` covers the historic IDs, denied fragments and effect
cleanup. `ComingLater.test.tsx` covers headings, named links, breadcrumbs and axe.
`CIP1694/routes.cy.ts` checks HTTP 200, noindex, metadata, the canonical Learn
journey, bookmark compatibility, six locales and responsive layout.
The existing CIP content/navigation specs now target the reader, and every new
page is in the shell's production route matrix. Keep later page replacements in
that matrix and remove noindex only when the actual content is ready.

No new backend API, schema, secret, seeder, deployment step or remote CI trigger
is required. Deployment remains the release operator's normal workflow.

For visual rechecks, render all three placeholders at 375 and 1280 px in both
light and dark. Seed `1694.preferences` with `{ "v": 1, "theme": "light" }`
(or `"dark"`) before navigation, wait for local fonts, and inspect the main
heading, paragraph, badge and home action. Check document width against the
viewport, page errors, and axe on `main` including colour contrast. Keep a
representative phone/light and desktop/dark capture with the review evidence;
structural agreement with the referenced boards is not pixel-parity sign-off.
