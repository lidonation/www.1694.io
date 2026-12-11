# Ledger logos and app icons

[Issue #249](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/249)
implements the approved outlines from
[brand spec 02](specs/ui-ux/02-brand-and-logo.md).

## Component

Import `Logo` from `@/components/ui/Logo`. `variant` is `wordmark` (default),
`stacked` or `symbol`. `size` is the artwork height in CSS pixels, not its padded
layout box. Defaults are 32, 64 and 48 px respectively. The component clamps to
24, 48 and 24 px minimums; non-finite sizes use the default. Symbol sizes below
48 px automatically use the small-symbol master. The 16 px mark is only for the
favicon, not a component variant.

The component reserves clear space internally and never flex-shrinks the artwork.
Do not remove its padding or override its aspect ratio. Clear space is at least
half one row's numeral height; tile variants reserve a conservative larger gap.
Allow for this padded box when laying out a header, link or footer.

`theme` may force `light` or `dark`; omit it to inherit the nearest `data-theme`.
Wordmark and stacked fills use `text-primary`, `action-primary` and `accent`.
The symbol tile stays brand blue with white numerals in both themes, as the
approved masters require; it does not use the dark theme's action colour.
Every SVG exposes the accessible name `1694.io` and cannot receive focus.
There are no font, client-state or external-image dependencies.

The header uses the wordmark and the footer uses stacked on its fixed dark
background. Their full redesigns remain in #256 and #259. Network names are
never logo variants; text labels belong in the wallet dropdown, not inside the
artwork. The wallet dropdown is not redesigned here. Superseded PNG/SVG files
are left in place for other legacy consumers; these two logo slots no longer
use them. Logos identifying other organisations are unchanged.

## Assets and metadata

The approved masters live under `docs/specs/ui-ux/assets/brand/`.
`frontend/src/components/ui/logo.artwork.tsx` preserves their outlined geometry;
`Logo.test.tsx` compares rendered shapes against the source masters. If approved
geometry changes, update both the masters and the inline JSX together.

Run `node scripts/generate-brand-icons.mjs` from `frontend` to refresh the static
assets without installing an image library:

- `1694-symbol-{180,192,512}.png` are copied byte-for-byte to
  `public/icons/1694-{180,192,512}.png`.
- `public/favicon.ico` embeds three native PNG frames: `1694-favicon-16.png`,
  `1694-symbol-small-32.png` and `1694-symbol-48.png`. No resampling is used.

`src/app/manifest.ts` is Next's manifest metadata route.
`src/lib/brandMetadata.ts` adds the manifest, favicon and 180 px Apple touch icon
to every locale layout. The old `src/app/favicon.ico` is removed so file-based
metadata cannot override the new icon links. The locale proxy bypasses
`.webmanifest`, just as it bypasses the PNG and ICO assets.

The manifest uses root-relative, same-origin URLs with no network or locale in
the identity. Launching `/` preserves the existing browser language selection.
Icons are `purpose: any`: the approved tight-cropped tile is not advertised as
maskable artwork. This ticket does not introduce service workers, offline
caching, an install prompt or a full offline-app promise.

## Verification

Run `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test --maxWorkers=6`
and `pnpm build`. With the production server running, the active Cypress suite
includes `Brand/brand.cy.ts`: light/dark, 375/1280 px, SVG fills, the home/footer
marks and metadata asset responses. Existing navigation, locale, theme and
font specs continue to run. Unit tests also validate ICO frames and exact PNG
content against the approved sources, plus manifest bypass and the unchanged
bare-address language chooser.

Lighthouse removed its PWA category in version 12. Use Chromium's manifest and
installability diagnostics for current browser validation rather than claiming
a removed Lighthouse installability score. Real browser-chrome tab appearance
and a physical device home-screen install remain human checks.
