# UI/UX 03 — Design system, home and shell

| | |
| --- | --- |
| Ticket | [#237](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/237) |
| Status | **Ready for review.** Everything the ticket asks for is drawn and checked on Penpot revision 234. Foundation colours, header, icon set and favicon were approved or directed by Darlington on 15 and 16 November 2026. Awaiting his review: components, shell, home, the two Learn pages, the system pages and the shared library |
| Depends on | [`01-redesign-brief.md`](01-redesign-brief.md) (decisions D1–D8), [`02-brand-and-logo.md`](02-brand-and-logo.md) (identity, typeface) |
| Penpot | File [1694.io 2.0](https://penpot.2lovelaces.io/?screen=workspace&team-id=d80f2735-27cc-8194-8008-648e6a3bb597&project-id=c3a5d485-2367-8175-8008-649c955fd040&file-id=567e025f-9099-812e-8008-f346ae1e37b3) (`567e025f-9099-812e-8008-f346ae1e37b3`), revision 234, pages `05 Foundations` to `12 Prototype`. The file is published as a shared library |
| Tokens | [`assets/tokens.json`](assets/tokens.json) |

Design-only. The token map in section 2.5 describes how the proposed system relates to the existing code; changing the code is later work.

## 1. Progress

| Part | State |
| --- | --- |
| Foundations: colour roles, type scale, spacing, radius, grid | Colours approved; rest drafted, section 2 |
| Core components | Drawn in light and dark, section 3 |
| Shell: header, dropdowns, mobile menu, footer, breadcrumbs | Drawn in light and dark; header redrawn to Darlington's direction, section 4 |
| Home | Drawn at 1280, 768 and 375 px in both themes, with loading, error, stale, connected and owner states, section 5 |
| Learn › About DReps and Learn › CIP-1694 | Drawn at the three widths in both themes, with their states, section 6 |
| Not found, unknown DRep ID, section loading, could not load | Drawn, section 7 |
| Six languages | Every screen's default state at 1280 and 375 px in light, and one dark board in Japanese or Chinese, sections 5 to 7 |
| Shared library: colour styles, text styles, components with variants | Built and published, section 8 |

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
| `body.strong` | Source Sans 3 | 600 | 16 / 24 | 16 / 24 | Names in lists. Added with the home page |
| `caption.strong` | Source Sans 3 | 600 | 12 / 16 | 12 / 16 | Badges, network label. Added with the library |
| `mono.large` | Source Code Pro | 400 | 18 / 26 | 18 / 26 | Headline figures in the register panel. Added with the home page |
| `mono.small` | Source Code Pro | 400 | 12 / 16 | 12 / 16 | IDs in dense panels. Added with the library |

- 12 px is the smallest size used anywhere.
- Japanese and Simplified Chinese use Noto Serif JP / SC for the serif styles and Noto Sans JP / SC for the rest, at the same sizes, with the line height of running text raised to 1.7. One-line interface labels keep the scale's line height.
- When the library was built, every text on pages 06 to 10 was moved onto this scale. Sizes that had crept in (11, 13, 15, 17 and 19 px) are gone.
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

Drawn on Penpot page `06 Components`, once per theme. Every state listed is drawn. Each part is a copy of a main component on page `11 Library` (section 8). Alerts carry a full hairline border in the status colour, not a side stripe; loading placeholders use `border.subtle` so they show on both white and the page surface.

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
| Header, 1280 px | Logo on the left; DReps · Proposals · Analytics · Pulse · Learn centred in the space between, Learn with a chevron because it opens a menu of its pages (About DReps, CIP-1694, Constitution); four icon-only buttons on the right: language, theme, notifications, wallet. Each opens a dropdown under it. The wallet icon takes the primary colour once a wallet is connected, and shows a spinner while connecting. Notifications show the unread count |
| Header, 768 px | As 1280 px: logo, centred navigation, the same four icons |
| Header, 375 px | Logo, notifications, wallet, menu button. Language and theme are in the menu |
| Mobile menu, 375 px | Signed out: navigation in 48 px rows with the current section marked (DReps, Proposals, Analytics, Pulse and the three Learn pages, each on its own row), language, theme, Connect wallet, external links. Signed in: notifications with the unread count, navigation, the connected wallet, account items, Disconnect, language, theme |
| Language menu | English, Deutsch, Kiswahili, Tiếng Việt, 日本語, 简体中文, each in its own name |
| Wallet dropdown | Not connected: "Connect a wallet" with the wallets found, a Network row with the network label, and a link for newcomers. Connected: the wallet and the network label at the top; My DRep profile, Claim or edit profile, Write a note, My voter page; Disconnect set apart below a divider. Replaces the owner side bar (D8) |
| Theme menu | Light, Dark, Match system, with the current choice marked |
| Keyboard | A "Skip to content" link as the first Tab stop, and a navigation item shown with the focus ring. Order: skip link, logo, navigation, language, theme, notifications, wallet |
| Notifications dropdown | Signed in with read and unread items (each with its subject, time and epoch), all read, loading, could not load with retry, signed out. Close in the header; "Mark all read" as a text button in a footer row |
| Breadcrumbs | Links, with the current page as plain text |
| Header in six languages | The 1280 px header with the navigation labels in each language |
| Footer, 1280 and 375 px | Stacked logo with a one-line description, Explore, Elsewhere (external, marked ↗), Project. Dark in both themes, on the dark `surface.sunken` with a `border.subtle` outline so it stays distinct from a dark page |

Behaviour:

- The selected navigation item is marked by an underline and weight.
- The header switches to the menu button below 1024 px.
- The language and theme switches show the current choice as text. A first visit follows the browser language and the system theme; the choice then persists. An unsupported language falls back to English.
- Unread notifications are marked with the word "Unread", a dot and a bold subject, with no tint. The sunken tint is kept for structure (table header, loading placeholders) and for the selected menu item. A coloured stripe is used for alert severity only.
- Icon-only buttons (Language, Theme, Notifications, Wallet, Menu, Close) carry a name for assistive technology and a tooltip.

Open points:

- **Copy.** All text on these boards is working copy. The German, Swahili, Vietnamese, Japanese and Chinese text is draft translation awaiting community review.
- **Footer wording.** The footer line and the "Project" links are placeholders to be confirmed.

## 5. Home

Penpot page `08 Home`. Route `/`. One board per width, theme, state and language, each at its real width. Changed on 17 November 2026 to Darlington's direction: title, Governance Outlook, order of the regions, seven activity rows with delegations, GovTool branding.

Job: tell a visitor what 1694.io is and get them to a DRep. Primary action: search. Reading order: what this is, search, the governance figures, what to do if you are a DRep, recent activity, where to learn, what happens on GovTool.

| Region | What is drawn | Rules |
| --- | --- | --- |
| Opening | Title "Cardano Voltaire Governance & Treasury Explorer" in `display`, one sentence, search field with a Search button, and two links: Browse all DReps, What is a DRep? | Search is the only primary button in the page body. The same field and button stack at 375 px. The title is also the line under the logo in the footer |
| Governance Outlook | Four items on ruled lines, then the source, the epoch and time of the last update, and a View analytics button that goes to `/analytics` | Beside the opening at 1280 px, under it below 1024 px. A figure that does not fit beside its label goes on the line under it |
| – Active / registered DReps | "812 / 1,204" with one bar showing the active share and its percentage | |
| – Voting power | The total, one stacked bar, and three figures: delegated to DReps, always abstain, always no confidence | Amounts are shortened to two decimals with a unit (₳ 5.21B, ₳ 212.46M). Each part has a square mark in its bar colour and its percentage, so colour is not the only cue |
| – Live / total governance actions | "7 / 63" | No chart |
| – Withdrawn / In Treasury | "₳ 312.40M / ₳ 1.68B" | No chart |
| DRep band | Visitor: "Are you a DRep?" with Claim your profile. Connected: who you delegate to, with View their timeline and Change DRep. Owner: your profile's status, with Edit your profile and Write a note | One band, three variants; never two at once. Sits above recent activity |
| Recent activity | The seven latest votes, notes and delegations. Each row: what happened (badge), who, on what, when. Ends with See all activity, which goes to `/cardano-governance-pulse` | A vote names the governance action as a link that opens GovTool, which the section says once. A note shows its title in quotes. A delegation shows the amount and the delegator's stake address. Names wrap to two lines before they truncate. On phones the badge leads the row |
| Learn | Two cards: About DReps, CIP-1694 | The CIP card says it is a long read in English |
| On GovTool | GovTool's mark and blue palette, what happens there, and a button that opens it | External: the label carries ↗ and a caption names the site and network. The mark is GovTool's `AppLogo.svg` from the IntersectMBO/govtool repository (Apache-2.0); its colours are GovTool's, not library colours |

States:

| State | What changes |
| --- | --- |
| Loading | Figures, bars and rows are placeholders that mirror the real layout; each block says what is loading |
| Error | The Outlook shows dashes and "We could not load the governance outlook" with Try again. Recent activity shows its own message and Try again. The rest of the page stays usable and says so |
| Stale | The source stays; a "Data may be stale" badge, one sentence, the epoch and time of the last update, and Check again. Row times agree with that update |
| Connected, owner | Header shows the connected wallet and the unread count; the DRep band changes as above |

All figures on the boards are sample values.

## 6. Learn

Penpot page `09 Learn`. Learn in the header opens a menu of the two pages; there is no Learn index page, so "Learn" in the breadcrumb is plain text.

Both pages share one layout: breadcrumb, title and lead, a contents list (a left rail at 1280 px with the current section marked; a control that opens the list below 1024 px), and a reading column capped at 720 px.

### 6.1 About DReps (`/dreps`)

| Section | What is drawn |
| --- | --- |
| What a DRep is | One paragraph |
| What DReps vote on | The seven governance action types as a two-column table; it becomes a list of label and description below 768 px |
| How delegation works | Three numbered steps and an information alert: delegation happens on 1694.io |
| Choose a DRep | Visitor: one sentence and Browse all DReps. Connected: "Your delegation" with View their timeline and Change DRep. Owner: "Your profile" with Edit your profile and Write a note |
| Become a DRep | Registration is on GovTool, external. Not shown to an owner |

### 6.2 CIP-1694 (`/learn/cip-1694`)

The CIP text is shown in its original language in every locale. Links to the old in-page anchors on `/` need a redirect (see the brief, section 4). Reworked on 17 November 2026 to follow the real document.

| Part | What is drawn |
| --- | --- |
| Head | Title and subtitle, source and status badges, the document's status and creation date, when the source last changed and at which commit, Read on GitHub (external) |
| Contents | The real headings: Abstract, Motivation, Specification with its five parts, Rationale, Path to Active, Acknowledgements, Copyright, then Ongoing workstreams and History of the conversation |
| Body | Every second- and third-level heading of the source (33), each with its opening paragraph taken from the source. Under Governance actions: the seven action types as a table, the ratification table (four columns; label and value pairs below 768 px) and a code block. The full text is not drawn; the boards show the structure and the kinds of content |
| Ongoing workstreams | Seven groups, each a list of items with a status badge and one line of detail: Constitution, Constitutional committee, Hard forks, Leios and the guardrails, Treasury and budget, Research funded by the treasury, Governance proposals in the CIP process. The Constitution group links to a Learn › Constitution page |
| History of the conversation | The discussion is closed. One paragraph says where it took place (pull request 380, opened 17 November 2022, merged 30 June 2023, last comment 1 July 2024) and that all 753 comments are kept on the site; then the comments in order, a button for the next 20, and a link to the original pull request (external) |
| Loading | Title stays; contents and body are placeholders; "Loading CIP-1694…" |
| Error | "We could not load CIP-1694", the reason, Try again and Read on GitHub |

Where the workstream content comes from: governance actions from the Koios `proposal_list` endpoint and pull requests from `cardano-foundation/CIPs`, both read on 17 November 2026; the constitution's versions from `IntersectMBO/cardano-constitution`. One item is marked "Not found": we could not find a published amendment to the constitution's guardrails for the Leios parameters. The list is editorial content and needs an owner and a way to keep it current when it is built.

Ongoing workstreams and History of the conversation are in English on every language board; they are not translated yet.

Not drawn, to settle when the reader is built against the real document: images and figures, nested lists, inline code, and a code line too long for 375 px (it should scroll sideways inside its block).

### 6.3 Pages to build later

| Page | Route | Reached from |
| --- | --- | --- |
| Analytics | `/analytics` | Header, mobile menu, footer, View analytics on the home page |
| Pulse | `/cardano-governance-pulse` | Header, mobile menu, footer, See all activity on the home page |
| Learn › Constitution | not set | Learn menu, Read the constitution on the CIP-1694 page |

They are not designed. In the prototype each is a placeholder board marked "Page to build later". None has a ticket yet.

## 7. System pages

Penpot page `10 System pages`.

| Page | What is drawn |
| --- | --- |
| Not found | "Page not found", the address that was asked for, Browse all DReps and Go to home |
| Unknown DRep ID | "No DRep with this ID", the full ID, the network it was looked up on, and a search field already holding the ID |
| Section loading | The shell stays; breadcrumb, title and content are placeholders; a text says what is loading |
| Could not load | "We could not load this page", that the wallet and settings are not affected, Try again and Go to home |

## 8. Shared library

Penpot page `11 Library`. The file is published as a shared library, so the screen tickets can use it from their own files.

| Asset | What exists |
| --- | --- |
| Colour styles | 46: every colour role, once under `Light` and once under `Dark` |
| Text styles | 51: the type scale for desktop and mobile, and the same scale in the Japanese and Chinese faces |
| Components | 19 components in each theme (38 variant sets, 136 variants): Button, Icon button, Link, Field, Search field, Select button, Filter chip, Tabs, Badge, Network label, Alert, Breadcrumbs, Menu, Pagination, Table, Modal, State panel, Header, Footer |

How the pages use it, measured on revision 234:

- Pages 06 to 10 hold 1,561 component copies. Every one points at a main component on page 11.
- On pages 06 to 10, 85 to 100% of fills and strokes are library colours (lowest on the system pages and the shell, where the footer logo is a large share of a short page; on the home page the GovTool panel uses GovTool's colours) and 91 to 99% of text is a library text style.
- Pages 00 to 05 (read me, diagrams, logo, foundations sheets) are documents and are not built from the library.

Limits:

- Light and dark are variants and separate colour styles, not Penpot themes: switching a screen between themes means swapping variants.
- Components are fixed-size drawings. They do not use Penpot's flex layout, so a copy with a longer label is resized by hand.
- Whether editing a main component or a colour style updates every copy was checked by structure (every reference resolves; Penpot's own file validation reports no errors), not by making an edit in the editor.
- Parts that belong to later tickets are not in the library yet: avatar, copy-ID control, metric card, select, checkbox, radio, textarea, tooltip, toast, stepper.

## 9. Prototype

Penpot page `12 Prototype`. Penpot can only link boards that are on the same page, so the prototype has its own page with one clickable copy of each screen at 1280 px, light theme: Home, About DReps, CIP-1694, Not found, a Learn menu overlay, and seven placeholder boards for pages that are not designed (DReps, Proposals, Analytics, Pulse, Constitution, DRep profile, Wallet and profile).

- Two flows: "1694.io from the home page" and "Page not found". Open the file in View mode to use them.
- 245 click targets: 170 go to another board, 64 open an external site, 11 open the Learn menu. Header, footer, breadcrumbs, buttons and links are wired on every board.
- Checked by clicking in Penpot's viewer: ten targets on the home board and the Learn menu all landed on the right board.
- Not in the prototype: the 375 px screens and the mobile menu, the dark theme, in-page contents links, the notification and wallet dropdowns, search results.
- The boards are plain copies, not component copies, and are rebuilt with the other pages.

## 10. Penpot source

| Page | Id |
| --- | --- |
| `05 Foundations` | `7ea5c827-a84b-421a-8f26-4df44445b5c9` |
| `06 Components` | `726e3c8f-bec8-4f36-9050-9c6bbd221728` |
| `07 Shell` | `b3089c9e-fe89-4d61-938d-2f3ff13e6c7e` |
| `08 Home` | `b74846ca-74d3-5ca1-809b-77dd6cf50c45` |
| `09 Learn` | `ca3cd1cc-cca9-5ba7-8c55-c8c508615f69` |
| `10 System pages` | `e5f38e01-6f6f-5d70-a9f5-6ad493f23ade` |
| `11 Library` | `f88dc44e-ac54-5c7e-9668-f12a7034e4b5` |
| `12 Prototype` | `6777a122-d2ec-582c-86e2-35ba65969e18` |

Boards on pages 08 to 10 are named `Screen — width — theme — state or language`, for example `Home — 375 — light — stale`. There are 27 home boards, 42 Learn boards and 27 system boards.

Coverage against section 7 of the brief:

| Screen | Widths × themes | States | Languages |
| --- | --- | --- | --- |
| Home | 1280, 768, 375 × light, dark | loading, error, stale, connected, owner at 1280 and 375, light | de, sw, vi, ja, zh at 1280 and 375, light; ja at 1280, dark |
| About DReps | 1280, 768, 375 × light, dark | connected, owner at 1280 and 375, light | the same five at 1280 and 375, light; zh at 1280, dark |
| CIP-1694 | 1280, 768, 375 × light, dark | loading, error at 1280 and 375, light | labels in the same five at 1280 and 375, light; ja at 1280, dark |
| System pages | 1280, 768, 375 light; 1280 dark, for each of the four | they are states | not found in the same five at 1280 and 375, light; zh at 1280, dark |

## 11. What has and has not been checked

Checked on 17 November 2026 on Penpot revision 234, covering every board except page `03 Logo directions`: 165 boards.

| Check | Result |
| --- | --- |
| Boards rendered by Penpot's own renderer and reviewed by eye | All 165 boards rendered at revision 234. The assistant looked at the home, CIP-1694, shell and prototype boards after the changes of 17 November; not every language board was read closely |
| Independent design critique (impeccable, design review only) | Components and shell: three rounds, 25 then 28 of 40. Home, Learn and system pages: two rounds, 27 then 30 of 40, no blocker or major left, on revision 115. **The changes of 17 November 2026 (Governance Outlook, activity rows, CIP-1694 page, menus, prototype) have not had an independent review** |
| File structure | Pass, no errors. Penpot's own file validation, run in the editor, also reports no errors |
| Containment, target size, overlap and contrast | Pass: 65,156 checks, none failed, of which 12,442 are contrast samples |
| Text fits its box | Pass, measured two ways. From the font files: 11,486 of 11,486. In the page Penpot renders: no text taller or wider than its box on any of the 165 boards; two boxes on older sheets are one line taller than their text |
| Tokens | Pass: 95 tokens, no duplicate or broken references |
| States and flows | 50 states declared and covered on paper. The prototype on page 12 was clicked in Penpot's viewer for the home board and the Learn menu (section 9); the other boards' targets were checked by structure only (every destination exists) |
| Foundation colours judged by eye | Approved by Darlington, 15 November 2026 |
| Library | 1,561 component copies on pages 06 to 10, all pointing at a main component; no broken colour, text-style or component reference (section 8) |
| Approval | **Not yet.** Components, shell, home, Learn, system pages and library are reviewed by the assistant and an independent reviewer, not yet by Darlington |
| Translations | Draft, by the assistant. A second model checked every string in the five languages and its corrections were applied (34 strings). Not checked by native speakers; members of the community will review them (Darlington, 16 November 2026). Swahili governance terms and "pochi" for wallet need that review most |
| Control size on phones | Accepted by Darlington on 16 November 2026: controls are 40 px tall at 375 px, above the 24 px WCAG 2.2 AA minimum and below the 44 px platform guideline |
| Favicon at 16 px | Settled. The stacked numerals were not legible at that size, so the 16 px favicon is "16" on the ledger rule; see `02-brand-and-logo.md` |
| Header | Redrawn on 16 November 2026 to Darlington's direction: icon-only buttons on the right, navigation centred. Not yet tested with users: a first-time visitor has to recognise the wallet icon to connect. The network label was moved out of the header into the wallet dropdown at his request, so on the preview site nothing in the header says it is a test network |
| Icon set | Lucide (ISC licence), chosen by Darlington on 16 November 2026. Header icons, menu, close, chevron and check use it at 20 px and 16 px |

Open, for Darlington or the tickets that follow:

| Item | Why it is open |
| --- | --- |
| The header menu under Learn | New on these boards. With no Learn index page it needs a menu or a page. Drawn as a menu with a chevron |
| Navigation below 1024 px | With Analytics and Pulse added, five items no longer fit beside the icons at 768 px, so the navigation moves into the menu button below 1024 px |
| Analytics, Pulse and Learn › Constitution | Linked from the header, home and CIP page but not designed and without tickets (section 6.3) |
| Ongoing workstreams content | Compiled by the assistant from public sources on 17 November 2026; needs a check by someone who follows governance, and an owner |
| Comments shown on the CIP page | Three real comments from the pull request are quoted on the boards as samples |
| Navigation is centred between the logo and the icons, so it sits about 54 px left of the page centre | His instruction; the reviewer noticed it on sparse pages |
| "Active DReps" is not explained on the home page | It is defined on the directory, ticket #239 |
| Home shows no keyboard shortcut or other accelerator | Not asked for; the reviewer scored efficiency 2 of 4 |
| CIP reader: images, nested lists, inline code, very long code lines | To settle against the real document when it is built |
| 320 px and 200% zoom | Not drawn. The 375 px boards use one column and wrap all text, so they are expected to reflow; nothing was rendered at 320 px |
| Editing a library component to see every copy follow | Not exercised in the editor; checked by structure only |
| Real interaction | Not tested: hover, focus order, dropdown behaviour and the wallet flow are specified, not run |

These checks cover pages 00 to 11 of the Penpot file. The screens in #238–#245 are not designed yet.
