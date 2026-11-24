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

### Navigation and data components

[Issue #254](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/254)
adds the heavier shared parts. Types are in `navigation.types.ts`. The old
`TabGroup`, `BreadCrumbs`, `MenuDropDown`, `Pagination` and `atoms/modal` stay
until their screens are redesigned.

| Component     | Built on                   | Notes                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Tabs`        | `@ui-sdk/react/tabs`       | Named tab list over a subtle rule. Selected is bold with a 3 px action underline, never colour alone; a hidden bold copy keeps widths steady. Arrow keys, Home and End                                                                                                                                                                                                                     |
| `Breadcrumbs` | next-intl `Link`           | Ordered list in a named `nav`. A level without `href` (such as Learn) is plain text; the last level is the current page (`aria-current`) and truncates. Optional `label` when a page shows two trails                                                                                                                                                                                      |
| `Menu`        | `@ui-sdk/react/menu`       | Base for the Learn, language, theme and wallet menus. Opens under the trigger aligned to its right edge; Escape and an outside press close it and focus returns to the trigger; arrows, Home and End move. 44 px rows outlined in `border.control`. With `selected` and `onSelect` it is a choice menu whose selected row carries a check; otherwise items run `onSelect` or follow `href` |
| `Pagination`  | `@ui-sdk/react/pagination` | 40 px targets, the current page filled, and a text summary ("Page 2 of 12 · 20 per page"). Buttons, or links with `getHref`                                                                                                                                                                                                                                                                |
| `Table`       | `table` and a list         | IDs and figures with `mono`, figures with `align: 'end'`, long text with `truncate`, the sorted column with `sort` (`aria-sort` and an arrow), sortable headers as buttons with `onSortChange`, hover in `state-hover`, and a per-column `fallback` such as "No name provided". Below 768 px the rows render as cards of label and value pairs                                             |
| `Modal`       | `@ui-sdk/react/dialog`     | The frame every dialog builds on: 352 px panel over the scrim, an `h2` title in `title-sm` that labels the dialog and is its only heading (never an `h1`), the close icon button, a scrolling body and an `actions` row. Focus is trapped, Escape closes, focus returns and page scroll is locked                                                                                          |

UI SDK 0.1.0-beta.10 defines its pagination primitive with a link part that
fails the library's own focus self-check, which throws under the strict test
mode. `src/tests/setup.ts` loads that one module with strict mode off and turns
it back on for every render; remove those lines when the library is upgraded.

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
