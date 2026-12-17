# Header navigation (#256)

The existing shared `AppShell` owns the single `Header`. The header is 72 px
including its bottom border. Its `.shell-container` uses the existing content
grid, including 1440 px content and 48 px margins at 1536 px. Navigation is
centred in the available space between the logo and actions, not the viewport.
It uses Source Sans 3 at 16 px/600 from the Shell boards. The two navigation
popups stay 220 px wide, anchored at their trigger. Each is a UI SDK Navigation
Menu disclosure; choices use UI SDK Menu radio items. No application menubar
roles or custom keyboard/focus/dismissal handlers are added.

`components/layout/header.types.ts` locks the canonical destinations and an
optional trigger adapter for the two legacy controls. Passing no adapter keeps
the old wallet/notification triggers intact for their existing callers. The
header supplies icon buttons, preserves unread counts, and opens the existing
notification list, login or connected-wallet details. These contents remain
MUI until #257. The connected icon is primary; connecting shows a named,
disabled spinner with reduced-motion support.

At 1024 px the desktop navigation appears and the mobile trigger disappears.
Search is the first header action at all widths and opens the same global
search overlay as the homepage field. At 768 px, the language icon appears.
Below that, search, notifications, wallet and the mobile-menu trigger remain.
Theme is available only in Preferences, via the wallet menu on desktop or the
navigation drawer on mobile.
The canonical new destinations are intentionally used before #260 implements
all their pages; it owns those pages and old `/proposals` redirects.

Language choices use their native names. Switching uses next-intl's router
and the locale-free pathname, preserving query and fragment. It writes only
`language` through the shared seven-field preferences store, preserves valid
sibling choices, discards unknown fields, recovers malformed entries and still
navigates if storage is denied. No locale cookie is written. Changing the theme
in Preferences preserves local/system synchronization, storage recovery and
cross-tab behavior. A failure saving any preference uses the shared warning and
retry, not a second store. Its generic warning has draft translations in all
catalogs; community review remains in #336.
All shell copy lives in the six message catalogs; non-English additions remain
draft translations pending community review.

## Verification

From `frontend`, using the pinned Node 26.13.1 and pnpm 12.21.0:

```sh
pnpm format
pnpm lint
pnpm typecheck
pnpm test --maxWorkers=6
pnpm test:icons-bundle
pnpm build
pnpm start --hostname 127.0.0.1 --port 3256
# Separate terminal, with a build using the matching fixture backend URL:
CYPRESS_BASE_URL=http://127.0.0.1:3256 CYPRESS_BACKEND_URL=http://127.0.0.1:8256 \
  pnpm exec cypress run --browser chrome --config retries=0,video=false
```

`Header.test.tsx` checks canonical routes, active-state boundaries, all choice
names, storage recovery, path/query/fragment preservation, global search,
keyboard Escape/focus, progress and automated accessibility. The UI SDK bridge
uses explicit menu component refs after querying named controls, because the
composed tooltip shares its trigger's accessible name. `HeaderControls.test.tsx`
checks retained unread counts, notification contents and connected-wallet logout
without a real wallet or service. The icon bundle guard lists only the 25 named
Lucide symbols used by shared components.

`cypress/e2e/Header/header.cy.ts` checks all six languages at 1024 and 1280 px,
both themes at 375, 768 and 1536 px, the 48 px margins, navigation centring,
220 px anchored menus, keyboard Down/Escape, header search, locale and theme
persistence, and legacy notification/login contents. Interactions wait for
`header[data-header-hydrated=true]`, proving client hydration rather than acting
on server markup; the SEO response check and the metadata and home-snapshot
browser scripts use the same marker.
Separate native Chromium keyboard checks cover Enter, Space and Escape.
Existing desktop navigation regressions now use a 1280 px viewport and semantic
selectors; the mobile regression still uses the existing drawer and list link.
No CI settings, API behavior, database or real-wallet authorization changed.
