# UI/UX 03 — Design system, home and shell

| | |
| --- | --- |
| Ticket | [#237](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/237) |
| Status | **In progress, draft.** Foundation colours approved by Darlington on 15 November 2026. Components and shell (sections 3 and 4) are drafted and not yet reviewed. The home and Learn pages are not yet designed |
| Depends on | [`01-redesign-brief.md`](01-redesign-brief.md) (decisions D1–D8), [`02-brand-and-logo.md`](02-brand-and-logo.md) (identity, typeface) |
| Penpot | File [1694.io 2.0](https://penpot.2lovelaces.io/?screen=workspace&team-id=d80f2735-27cc-8194-8008-648e6a3bb597&project-id=c3a5d485-2367-8175-8008-649c955fd040&file-id=567e025f-9099-812e-8008-f346ae1e37b3) (`567e025f-9099-812e-8008-f346ae1e37b3`), revision 28, pages `05 Foundations`, `06 Components`, `07 Shell` |
| Tokens | [`assets/tokens.json`](assets/tokens.json) |

Design-only. The token map in section 2.5 describes how the proposed system relates to the existing code; changing the code is later work.

## 1. Progress

| Part | State |
| --- | --- |
| Foundations: colour roles, type scale, spacing, radius, grid | Colours approved; rest drafted |
| Core components (buttons, inputs, tabs, badges, cards, tables, pagination, alerts, menus, modal, loading / empty / error) | Drafted in light and dark, section 3 |
| Shell: header, mobile menu, footer, breadcrumbs, notification drawer, language and theme switches | Drafted in light and dark, section 4 |
| Home landing, Learn › About DReps, Learn › CIP-1694, not found, loading | Not started |
| Rendered review at 375, 768 and 1280 px in both themes and six languages | Not started |

## 2. Foundations

### 2.1 Colour roles

Components refer to roles, never to raw colours. Every role has a light and a dark value. "Ratio" is the contrast against the surface the role sits on, calculated from the hex values; the target is 4.5 : 1 for text and 3 : 1 for control outlines and focus.

| Role | Light | Dark | Ratio light / dark | Use |
| --- | --- | --- | --- | --- |
| `surface.page` | `#F6F7FB` | `#0B1020` | – | Page background |
| `surface.raised` | `#FFFFFF` | `#141B31` | – | Cards, tables, menus, modals |
| `surface.sunken` | `#EDF0F7` | `#070B17` | – | Wells, table header, code |
| `border.subtle` | `#DDE2EC` | `#232C45` | – | Dividers, card outlines |
| `border.control` | `#6B7690` | `#7C89A6` | 4.5 / 4.9 on `surface.raised` | Input and button outlines |
| `text.primary` | `#0B1430` | `#EEF1F8` | 17.0 / 16.7 on `surface.page` | Body text, headings |
| `text.secondary` | `#4F5A70` | `#A3AEC4` | 6.5 / 8.5 on `surface.page` | Supporting text, captions |
| `action.primary` | `#0033AD` | `#8FB0FF` | 9.4 / 8.9 on `surface.page` | Primary buttons, links, selected |
| `action.primary-hover` | `#001F68` | `#B5CBFF` | 14.1 / 11.7 on `surface.page` | Hover and pressed |
| `action.on-primary` | `#FFFFFF` | `#0B1020` | 10.1 / 8.9 on `action.primary` | Text on primary buttons |
| `accent` | `#FF640A` | `#FF8A47` | 2.8 / 8.1 on `surface.page` | Ledger rule, highlights; never text on light |
| `accent.text` | `#993C06` | `#FF8A47` | 6.5 / 8.1 on `surface.page` | Accent-coloured text |
| `focus.ring` | `#0033AD` | `#8FB0FF` | 9.4 / 8.9 on `surface.page` | 2 px focus outline with 2 px offset |
| `status.success` | `#1A6B38` | `#6FDF8E` | 6.6 / 10.3 on `surface.raised` | Confirmed, active |
| `status.success-bg` | `#E4F5EA` | `#10291A` | – | Success badge and alert fill |
| `status.warning` | `#7A4F00` | `#FFC14C` | 7.1 / 10.5 on `surface.raised` | Stale, pending, preview network |
| `status.warning-bg` | `#FFF3D1` | `#2E2200` | – | Warning badge and alert fill |
| `status.danger` | `#B3261E` | `#FF8A80` | 6.5 / 7.5 on `surface.raised` | Errors, failed, retired |
| `status.danger-bg` | `#FCEBEA` | `#3A1414` | – | Error badge and alert fill |
| `status.info` | `#146C82` | `#A0D3E0` | 6.0 / 10.5 on `surface.raised` | Source, freshness, external |
| `status.info-bg` | `#E2F2F6` | `#082C35` | – | Info badge and alert fill |

Status text on its own tinted background was also checked: success, warning, danger and info each reach at least 5.2 : 1 in light and 7.1 : 1 in dark.

The accent orange is 2.8 : 1 on the light page, so it is used for the ledger rule and highlights only. Orange text uses `accent.text`.

Status is never shown by colour alone: every badge and alert carries a word, and where space allows an icon.

### 2.2 Type

| Style | Face | Weight | Desktop size / line | Mobile size / line | Use |
| --- | --- | --- | --- | --- | --- |
| `display` | Source Serif 4 | 600 | 48 / 56 | 34 / 40 | Home hero only |
| `heading.1` | Source Serif 4 | 600 | 36 / 44 | 28 / 36 | Page title |
| `heading.2` | Source Serif 4 | 600 | 28 / 36 | 24 / 32 | Section title |
| `heading.3` | Source Sans 3 | 600 | 22 / 30 | 20 / 28 | Card and panel title |
| `heading.4` | Source Sans 3 | 600 | 18 / 26 | 18 / 26 | Sub-heading, table group |
| `body.large` | Source Sans 3 | 400 | 18 / 28 | 18 / 28 | Lead paragraph |
| `body` | Source Sans 3 | 400 | 16 / 24 | 16 / 24 | Default text |
| `body.small` | Source Sans 3 | 400 | 14 / 20 | 14 / 20 | Tables, secondary text |
| `label` | Source Sans 3 | 600 | 14 / 20 | 14 / 20 | Buttons, tabs, form labels |
| `caption` | Source Sans 3 | 400 | 12 / 16 | 12 / 16 | Metadata; smallest size allowed |
| `mono` | Source Code Pro | 400 | 14 / 20 | 14 / 20 | DRep IDs, hashes, ada amounts |

- 12 px is the smallest size used anywhere.
- Japanese and Simplified Chinese use Noto Serif JP / SC and Noto Sans JP / SC at the same sizes, with body line height raised to 1.7.
- **Ada sign.** The Source faces do not contain ₳ (U+20B3). Noto Sans does (checked against the font file) and is the named fallback in the sans and mono stacks, so the sign renders from a known face rather than whatever the device supplies.
- Figures in tables and amounts use tabular numerals.

### 2.3 Spacing and radius

Spacing scale, in px: 4, 8, 12, 16, 24, 32, 48, 64, 96.

| Radius | Value | Use |
| --- | --- | --- |
| `radius.small` | 4 px | Badges, inputs inside tables |
| `radius.medium` | 8 px | Cards, inputs, menus |
| `radius.large` | 12 px | Modals, hero panels |
| `radius.pill` | pill | Buttons, chips, network label |

### 2.4 Grid and reference widths

| Width | Columns | Margins | Gutters |
| --- | --- | --- | --- |
| Mobile, 375 px | 4 | 16 px | 16 px |
| Tablet, 768 px | 8 | 32 px | 24 px |
| Desktop, 1280 px | 12 | 40 px | 24 px |

Content is capped at 1200 px. Layouts reflow between these widths with CSS; nothing depends on detecting a device, which is how the current header and timeline switch today.

### 2.5 Map to the existing code

The current system lives in [`globals.css`](../../../frontend/src/assets/styles/globals.css) (Tailwind `@theme` colours) and [`theme.ts`](../../../frontend/src/assets/theme.ts) (MUI). It has one theme, numbered colour scales and Poppins.

| Proposed role | Closest existing token | Note |
| --- | --- | --- |
| `surface.page` | new (replaces the body gradient) | new value |
| `surface.raised` | white | same value in light |
| `surface.sunken` | extra_gray #F3F5FF | new value |
| `border.subtle` | destructive-200 | new value |
| `border.control` | destructive-300 | new value |
| `text.primary` | titles #242232 | new value |
| `text.secondary` | destructive-300 | new value |
| `action.primary` | primary-300 | same value in light |
| `action.primary-hover` | primary-400 | same value in light |
| `action.on-primary` | white | same value in light |
| `accent` | secondary-300 | same value in light |
| `accent.text` | secondary-400 | same value in light |
| `focus.ring` | primary-300 | same value in light |
| `status.success` | success #6FDF8E | new value |
| `status.success-bg` | new | new value |
| `status.warning` | extra_yellow | new value |
| `status.warning-bg` | new | new value |
| `status.danger` | extra_red #FF4D4D | new value |
| `status.danger-bg` | new | new value |
| `status.info` | complementary-300 | new value |
| `status.info-bg` | complementary-100 / -400 | new value |

Other points for implementation:

- `--font-primary` (Poppins) and the MUI `fontFamily` are replaced by the three stacks in `tokens.json`.
- MUI sets every font weight to 400; the new scale needs 400 and 600.
- MUI buttons use a 50 px radius, which matches `radius.pill`.
- The `destructive` scale in `globals.css` is a neutral grey scale despite its name; errors use `extra_red`. The roles above name them for what they do.
- `general` and `extra` duplicate the `secondary` scale and have no role here.
- Active navigation currently uses Tailwind's `orange-500`, which is not a theme colour; it becomes `action.primary` with an underline, not colour alone.

## 3. Components

Drawn on Penpot page `06 Components`, once per theme. Every state listed is drawn.

| Component | Variants and states | Rules |
| --- | --- | --- |
| Button | Primary, secondary, text; default, hover, focus, disabled; primary also pending ("Waiting for wallet…"), drawn in a muted action colour so that only disabled is grey | 40 px tall, pill. A text button has no fill at rest. One primary button per view. A button that opens another site says so in its label and carries the ↗ mark, with the destination and network named beneath |
| Form field | Default, focus, error, disabled | Label above, always visible. Error text sits under the field and says how to fix it; the outline thickens as well as changing colour |
| Search | Default | Pill, placeholder names what can be searched |
| Filter chip | Applied | Shows the filter and its value, with a remove control |
| Tabs | Selected, unselected | Selected is marked by weight and an underline, not colour alone |
| Status badge | Success, danger, neutral, warning, info | Always a word plus a mark. Used for Active, Retired, Not claimed, stale data, data source, "You delegate to this DRep" |
| Network label | Mainnet, Preview | Text pill, as defined in the brand spec. Shown in the wallet dropdown and the confirmation modal, not in the header |
| Alert | Info, warning, danger, success | Title plus one sentence. Carries source and freshness messages |
| Table | Header with the sorted column marked; hovered row, row with the longest values, row with a missing name | IDs and figures in the mono face; figures right-aligned. Long names truncate at the column edge. Hover uses `state-hover`, its own step, so it cannot be confused with a selected item. A missing name reads "No name provided" in secondary text |
| Pagination | Previous, pages, current, next | 40 px targets, with a text summary of page and page size |
| Menu | Default, selected item | 44 px rows. The selected item carries a check mark. Outlined in `border.control`, since the outline is what separates a floating menu from the page |
| Modal | Confirmation: first delegation on mainnet; replacing a DRep on preview; waiting for the wallet | Title as a question, what changes, the full DRep ID, who the wallet delegates to now (and, when replacing, a sentence saying whose delegation is replaced), the network shown with the network label, a note that the wallet shows the fee, primary action, cancel, close. While the wallet is open the primary button is pending and a line says that Cancel closes the window and nothing is sent until the wallet approves |
| Loading, empty, error | Skeleton with a text label, empty with a way forward, error with retry | Every data view uses these three. Loading always carries words ("Loading DReps…"), not shapes alone |

Focus is a 2 px ring in `focus.ring`, offset 2 px, on every interactive component.

## 4. Shell

Drawn on Penpot page `07 Shell`, once per theme.

| Part | What is drawn |
| --- | --- |
| Header, 1280 px | Logo on the left; DReps · Proposals · Learn centred in the space between; four icon-only buttons on the right: language, theme, notifications, wallet. Each opens a dropdown under it. The wallet icon takes the primary colour once a wallet is connected, and shows a spinner while connecting. Notifications show the unread count |
| Header, 768 px | As 1280 px: logo, centred navigation, the same four icons |
| Header, 375 px | Logo, notifications, wallet, menu button. Language and theme are in the menu |
| Mobile menu, 375 px | Signed out: navigation in 48 px rows with the current section marked, language, theme, Connect wallet, external links. Signed in: notifications with the unread count, navigation, the connected wallet, account items, Disconnect, language, theme |
| Language menu | English, Deutsch, Kiswahili, Tiếng Việt, 日本語, 简体中文, each in its own name |
| Wallet dropdown | Not connected: "Connect a wallet" with the wallets found, a Network row with the network label, and a link for newcomers. Connected: the wallet and the network label at the top; My DRep profile, Claim or edit profile, Write a note, My voter page; Disconnect set apart below a divider. Replaces the owner side bar (D8) |
| Theme menu | Light, Dark, Match system, with the current choice marked |
| Keyboard | A "Skip to content" link as the first Tab stop, and a navigation item shown with the focus ring. Order: skip link, logo, navigation, language, theme, notifications, wallet |
| Notifications dropdown | Signed in with read and unread items (each with its subject, time and epoch), all read, loading, could not load with retry, signed out. Close in the header; "Mark all read" as a text button in a footer row |
| Breadcrumbs | Links, with the current page as plain text |
| Header in six languages | The 1280 px header with navigation and wallet labels in each language |
| Footer, 1280 and 375 px | Stacked logo with a one-line description, Explore, Elsewhere (external, marked ↗), Project. Dark in both themes, on the dark `surface.sunken` with a `border.subtle` outline so it stays distinct from a dark page |

Behaviour:

- The selected navigation item is marked by an underline and weight.
- The header switches to the menu button below 1024 px.
- The language and theme switches show the current choice as text. A first visit follows the browser language and the system theme; the choice then persists. An unsupported language falls back to English.
- Unread notifications are marked with the word "Unread", a dot and a bold subject, with no tint. The sunken tint is kept for structure (table header, loading placeholders) and for the selected menu item. A coloured stripe is used for alert severity only.
- Icon-only buttons (Language, Theme, Notifications, Wallet, Menu, Close) carry a name for assistive technology and a tooltip.

Open points:

- **Icons.** No icon set is chosen. The menu and notification buttons are placeholders. An icon set and its licence need a decision before the screens are final.
- **Copy.** All text on these boards is working copy. The German, Swahili, Vietnamese, Japanese and Chinese labels are unreviewed draft translations used to test length.
- **Footer wording.** The footer line and the "Project" links are placeholders to be confirmed.

## 5. Penpot source

| Board | Id |
| --- | --- |
| Foundations — colour roles | `9085d7ce-0f18-4189-aafb-79a3d72ab1dc` |
| Foundations — type scale | `68886f90-d1a7-4844-8546-e76203ea78a0` |
| Foundations — spacing, radius and grid | `b12675e5-c8fe-4149-a370-f65e2f97ca27` |
| Components — light | `00052dec-92c9-4b2b-a024-2d568ca79b97` |
| Components — dark | `83ce6760-20a6-4398-ab74-3a9ff5497560` |
| Shell — light | `eb2b67a5-80bf-428e-aa03-564fc374cfb8` |
| Shell — dark | `c82dfce7-16bc-4401-9ff3-aaf80aabf194` |

Page ids: `05 Foundations` `7ea5c827-a84b-421a-8f26-4df44445b5c9`, `06 Components` `726e3c8f-bec8-4f36-9050-9c6bbd221728`, `07 Shell` `b3089c9e-fe89-4d61-938d-2f3ff13e6c7e`.

The component and shell boards are drawn shapes, not yet reusable Penpot components with variants; converting them is still to do.

The boards document the values. They are not yet Penpot colour styles, typographies or tokens; those are created with the component library.

## 6. What has and has not been checked

Design-file audit of 16 November 2026, on Penpot revision 28, covering every board except page `03 Logo directions`.

| Check | Result |
| --- | --- |
| Boards rendered by Penpot's own renderer and reviewed by eye | Done for all 18 boards. 35 findings were logged and fixed, apart from the 16 px favicon below |
| Independent design critique (impeccable, design review only) | Run on the rendered boards three times by a reviewer that had not seen the fixes: 25 of 40 on the usability heuristics at first, 28 after the first round of fixes. Its five priority issues (table, signed-in mobile, delegation confirm, mixed meanings of shapes, notification drawer) are fixed in the file. Deferred to the tickets that own them: copy-ID, avatar and metric card (#239, #240); select, checkbox, radio, textarea, tooltip, toast and stepper (#238, #240, #242) |
| File structure | Pass, no errors |
| Containment, target size, overlap and contrast | Pass: 14,716 checks, none failed, of which 1,481 are contrast samples |
| Text fits its box, measured with the real fonts | Pass: 1,278 of 1,278 |
| Tokens | Pass: 87 tokens, no duplicate or broken references |
| States and flows | 33 states declared and covered on paper. Nothing was clicked: the file has no prototype links |
| Foundation colours judged by eye | Approved by Darlington, 15 November 2026 |
| Components and shell approved | **Not yet.** Reviewed by the assistant, not yet by Darlington |
| Translations | Header labels checked by a second model, not by native speakers: none wrong; Chinese "Learn" changed to 学习; German "Vorschläge" kept because the section also holds informal proposals; Swahili "pochi" for wallet needs a native reviewer. Members of the community will review the translations (Darlington, 16 November 2026). All other copy is working copy |
| Control size on phones | Accepted by Darlington on 16 November 2026: controls are 40 px tall at 375 px, above the 24 px WCAG 2.2 AA minimum and below the 44 px platform guideline |
| Favicon at 16 px | Settled. The stacked numerals were not legible at that size, so the 16 px favicon is "16" on the ledger rule; see `02-brand-and-logo.md` |
| Header | Redrawn on 16 November 2026 to Darlington's direction: icon-only buttons on the right, navigation centred. Not yet tested with users: a first-time visitor has to recognise the wallet icon to connect. The network label was moved out of the header into the wallet dropdown at his request, so on the preview site nothing in the header says it is a test network |
| Icon set | Lucide (ISC licence), chosen by Darlington on 16 November 2026. Header icons, menu, close, chevron and check use it at 20 px and 16 px |

These checks cover the boards that exist. The home page, the Learn pages and the screens in #238–#245 are not designed yet.
