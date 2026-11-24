# Shared UI controls

[Issue #252](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/252)
adds the first shared controls of the 2.0 design under
`frontend/src/components/ui/`. They follow
[spec 03, section 3](specs/ui-ux/03-design-system-and-shell.md#3-components) and
the variant sets on Penpot page `11 Library`. They are plain elements styled with
the token utilities, with behaviour from UI SDK. They use no MUI or Emotion.
The old `atoms/Button`, `atoms/SearchBar` and `atoms/DRepFilterChips` stay until
their screens are redesigned.

| Component      | Built on                          | Notes                                                                                                                                                                                                                                                                                                                                     |
| -------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`       | `@ui-sdk/react/button`            | `primary` (default), `secondary`, `text`; 40 px pill. Only primary has `pending` with a `pendingLabel` ("Waiting for wallet…"): muted action colour, `aria-busy`, presses ignored, focus kept, width kept and announced politely. `href` renders a link; `external` adds ↗, a hidden new-tab hint, `target="_blank"` and `rel="noopener"` |
| `IconButton`   | `@ui-sdk/react/button`, `tooltip` | `label` names it and is its tooltip. Disabled stays focusable with `aria-disabled` so the tooltip can still name it, as the UI SDK requires                                                                                                                                                                                               |
| `Link`         | next-intl `Link`                  | Internal links keep the locale. `external` behaves as on `Button`; `arrow` draws the trailing arrow                                                                                                                                                                                                                                       |
| `Field`        | `@ui-sdk/react/field`, `input`    | `label` above, always visible; `description`; `error` under the input says how to fix it, sets `aria-invalid` and `aria-describedby`, and thickens the outline                                                                                                                                                                            |
| `SearchField`  | `@ui-sdk/react/field`, `input`    | Pill with the search icon; `label` is the hidden name, `placeholder` names what can be searched                                                                                                                                                                                                                                           |
| `SelectButton` | `@ui-sdk/react/select`            | Pill showing the value; hidden `label`; the list follows the library menu (44 px rows, check on the chosen row)                                                                                                                                                                                                                           |
| `FilterChip`   | `@ui-sdk/react/button`            | One button showing the filter and its value; its name says it removes it                                                                                                                                                                                                                                                                  |

Every control draws a 2 px `focus-ring` outline offset by 2 px on keyboard focus.
Disabled controls leave the tab order, except the icon button.
Strings the controls supply themselves are in the `ui` message namespace.

A primary button can also return a Promise from `onClick`. UI SDK owns that
pending state and prevents duplicate presses; `pendingLabel` follows it until
the Promise settles. For caller-controlled `pending`, `pendingAnnouncement`
customizes the polite status text (an empty string silences it). Without an
override the status uses `pendingLabel`, then the localized loading message.

## Reviewing against the boards

`pnpm dev`, then open `/en/dev/components`. It shows every control and state in a
light and a dark section at once, to compare with `Components — light` and
`Components — dark` on page `06 Components` at 375 and 1280 px.

- The page file is `page.dev.tsx`. `next.config.js` registers the `dev.tsx` page
  extension only when `NODE_ENV` is not `production`, so `pnpm build` has no
  route for it and the production server answers 404 (checked by
  `cypress/e2e/DevPages/devComponents.cy.ts`).
- Hover and focus are drawn with `data-preview="hover"` or `"focus"`, read by the
  `ui-hover` and `ui-focus` variants in `globals.css`. Use those variants, not
  `hover:` and `focus-visible:`, in new controls so the page can show the state.
- Each theme section sets `data-theme`. The token generator also writes the light
  values for `[data-theme='light']`, so a light section renders light inside a
  dark page.

States not drawn on the boards follow the secondary button: `surface.sunken` on
hover, the focus ring, and `border.subtle` with `text.secondary` when disabled.
The icon button's tooltip and the select list are not in the library yet. They
use the raised surface with the control outline.

## Tests

`frontend/src/tests/components/ui/` has one file per control. They cover
keyboard activation, disabled behaviour, pending `aria-busy`, the field error
being announced, and an axe-core pass for every state (colour contrast is left
to the browser, since jsdom has no layout). `src/tests/app/devComponentsPage.test.tsx`
checks the page and its production exclusion.
