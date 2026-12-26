# UI/UX 03 — Design system, home and shell

| | |
| --- | --- |
| Ticket | [#237](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/237) |
| Status | **Design approval pending.** The [#684](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/684) footer remains a draft pending the variants and walkthrough in section 4.2a.1. The earlier sections are ready for documentation review. Built-browser verification is recorded in section 11.3; VoiceOver and NVDA checks remain open. The original checks at Penpot revision 234 are historical. The #367 pass ended at revision 1736; section 11.2 records its remaining design checks and gaps. Foundation colours, header, icon set and favicon were approved or directed by Darlington on 15 and 16 November 2026. **Action: Darlington:** review components, shell, home, the two Learn pages, the system pages and the shared library |
| Explore menu amendment | [Section 4.2b](#42b-the-explore-menu), 22 December 2026: replaces the Home icon of section 4.0 and the top navigation and mobile menu of section 4.2. Code baseline: `dev` at `3c531a21c`, built in [!1617](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/1617) |
| #684 amendment | [Footer contribution design](#42a-global-footer-contribution-row), 15 December 2026: Penpot r48/r21 handoff; rendered and interactive verification incomplete. No application changes. |
| #551 amendment | Shared activity parts implemented in the optimized library at revision 37; current Home/Timeline relinked in the main file at revision 3345. Design-only MR !851; full-file verification gates remain open. See [the #551 contract](551-pulse-library-contract.md) |
| #551 code baseline | `release/2.0.0` at `58797401`; design-only authoring/checks. Historical application verification below is not re-run or replaced |
| Code baseline | Section 4.2a: `dev` at `b9be3b7a` (documentation only). Historical built-browser verification on 27 November 2026 in [#271](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/271), from `release/2.0.0` at `f6f176e8`; section 11.3. This does not replace historical design evidence or design approval. |
| Review baseline | Documentation review: 22 November 2026. Design-pass evidence checked against the revision-1736 read-back; existing application-code baselines below remain historical and were not revalidated by this docs-only pass. Design approval and the open checks remain pending. |
| Depends on | [`01-redesign-brief.md`](01-redesign-brief.md) (decisions D1–D8), [`02-brand-and-logo.md`](02-brand-and-logo.md) (identity, typeface) |
| Penpot | File [1694.io 2.0](https://penpot.2lovelaces.io/?screen=workspace&team-id=d80f2735-27cc-8194-8008-648e6a3bb597&project-id=c3a5d485-2367-8175-8008-649c955fd040&file-id=567e025f-9099-812e-8008-f346ae1e37b3) (`567e025f-9099-812e-8008-f346ae1e37b3`), revision 234, pages `05 Foundations` to `12 Prototype`. The file is published as a shared library |
| Tokens | [`assets/tokens.json`](assets/tokens.json) |
| Amended | 21 November 2026, design pass [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367): the Penpot text styles carry the size-based names and each text is linked to its style by name; the shell decisions of 19 to 21 November 2026 (the Proposals menu, the footer links, the Home row of the mobile menu, the wallet dropdown, the info bubble's icon, the GovTool button on the home page) are drawn on every page. Written and read back at Penpot revision **1693**; the pass ended at revision **1736** after two further writes, the first of which redrew the type scale sheet of page `05 Foundations` (revision 1722). Section 11.2. On 29 November 2026: Recent activity on the home page is drawn in the timeline presentation of a DRep's profile, on all 29 boards of page `08 Home` and the two Home boards of page `12 Prototype`, at Penpot revision **2387**. Sections 5.4 and 11.4 |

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
| Large desktop, 1536 px | **Decided by Darlington on 19 November 2026, for every page.** The grid is section 2.4; the shell, home, Learn and system pages at this width are sections 4.1, 5.1, 6.4 and 7.1; checks in section 11.1 |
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
| `title-2xl` | Source Serif 4 | 600 | 48 / 56 | 34 / 40 | Was `display`. Typically the `h1` of the home page |
| `title-xl` | Source Serif 4 | 600 | 36 / 44 | 28 / 36 | Was `heading.1`. Typically the `h1` of every other page |
| `title-lg` | Source Serif 4 | 600 | 28 / 36 | 24 / 32 | Was `heading.2`. Typically an `h2` on reading pages (home, Learn) |
| `title-md` | Source Sans 3 | 600 | 22 / 30 | 20 / 28 | Was `heading.3`. Typically an `h2` on application pages and an `h3` in long documents |
| `title-sm` | Source Sans 3 | 600 | 18 / 26 | 18 / 26 | Was `heading.4`. Typically the `h2` of a side card or a dialog and the `h3` of a card in a list |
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
| `title-xl-mono` | Source Code Pro | 400 | 36 / 44 | 28 / 36 | The `h1` of a voter page: the shortened stake address. Added on 20 November 2026. Since revision 1693 it is a library text style (`Desktop / title-xl-mono` and `Mobile / title-xl-mono`) and the 76 texts that draw this `h1` on pages 12, 15 and 16 are linked to it; until then the boards drew it at these sizes, at weight 600, linked to no style (section 11.2). The weight is 400 (decided by Darlington, 20 November 2026) |
| `prose-h4` | Source Sans 3 | 600 | 18 / 26 | 18 / 26 | An `h4` inside user-written Markdown only. Added on 20 November 2026. The sizes of the three prose styles, 18 / 26, 16 / 24 and 14 / 20 px (size / line height), were decided by Darlington, 20 November 2026 |
| `prose-h5` | Source Sans 3 | 600 | 16 / 24 | 16 / 24 | An `h5` inside user-written Markdown only |
| `prose-h6` | Source Sans 3 | 600 | 14 / 20 | 14 / 20 | An `h6` inside user-written Markdown only |

- 12 px is the smallest size used anywhere.
- Japanese and Simplified Chinese use Noto Serif JP / SC for the serif styles and Noto Sans JP / SC for the rest, at the same sizes, with the line height of running text raised to 1.7. One-line interface labels keep the scale's line height.
- When the library was built, every text on pages 06 to 10 was moved onto this scale. Sizes that had crept in (11, 13, 15, 17 and 19 px) are gone.
- **Ada sign.** The Source faces do not contain ₳ (U+20B3). Noto Sans does (checked against the font file) and is the named fallback in the sans and mono stacks, so the sign renders from a known face rather than whatever the device supplies.
- Figures in tables and amounts use tabular numerals.
- **Title styles are named by size, not by level** (decided by Darlington, 20 November 2026). `display` and `heading.1` to `heading.4` became `title-2xl`, `title-xl`, `title-lg`, `title-md` and `title-sm`, so that no style name reads as a heading level. The Use column above is guidance on size; the level of a heading is set by section 2.2.1 and never by its style. The three `prose-` styles are named by level on purpose: user-written Markdown only ever produces `h4`, `h5` and `h6` (section 2.2.1, rule 7). [`assets/tokens.json`](assets/tokens.json) carries the new keys. The Penpot text styles and the board generator carry the same names since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): the 27 title styles were renamed in place and kept their ids, five styles were added (`title-xl-mono` in the desktop and the mobile scale, `prose-h4`, `prose-h5` and `prose-h6`), and each text is linked to its style by name. The library holds 56 text styles (section 11.2).

#### 2.2.1 Heading levels (required)

**Decided by Darlington, 20 November 2026:** "lets audit tokens for all on page headers to stick with a single H1 per page, then H2, then H3, in the hierarchy". This section is the rule for every page of the site; specs 04 to 08 point here. Build tickets [#255](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/255) (the rule and its automated check), [#247](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/247) (type styles) and [#243](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/243) (validation of every designed screen).

1. **Exactly one `h1` per page**, in every state: loading, empty, error and restricted. The shared layout adds none; each page supplies its own.
2. **Then `h2`, then `h3`.** No level is skipped going down.
3. **Page markup stops at `h3`.** A label inside a card ("Tally so far", "Final tally") names a group and is not a heading. The CIP-1694 page is the one exception: it shows a published document whose own fourth level stays `h4`.
4. **Dialog titles are `h2`.** A dialog never adds an `h1`; it is labelled by its title (`aria-labelledby`) and the page behind it is inert. Step titles inside a multi-step dialog are `h3`. A menu or popover that has a title (Notifications, Filters) uses an `h2` for it.
5. **Tabbed pages.** The profile and voter tabs are links to routes. The DRep's name, or on a voter page the stake address, is the `h1` on every tab, and the tab's name is an `h2` that is present for assistive technology and not drawn. The document title carries both ("Votes · Ada Lovelace").
6. **The voter page's `h1`** is the shortened stake address in `title-xl-mono`, with the full address as its accessible name.
7. **User-written Markdown starts at `h4`** (note bodies and responses; spec 08, sections 6.3 and 12). The levels are a ranking, counted per text (decided by Darlington, 20 November 2026): the shallowest level the author uses in that text becomes `h4`, the next level used becomes `h5`, and everything deeper is `h6`. A text with `#` and `###` and nothing between therefore gives `h4` and `h5`; a text that uses only `##` gives `h4`. Each note text and each response is counted on its own. `h1` to `h3` never come from Markdown. A page may therefore step from its `h1` or `h2` straight to an author's `h4`: **this skip is allowed inside user content only**, and nowhere in page markup.
8. **The level is semantic and independent of the type token.** A style sets how a heading looks and never decides its element: an `h2` may be drawn in `title-lg`, `title-md` or `title-sm`, and a large style is not a reason for a higher level.
9. A side column is an `aside` whose cards are headings at the level of the main column's sections, placed in the document where the spec puts them below 1024 px. Where a heading row opens and closes a card, the heading contains the button; the button does not replace the heading. Footer column titles (Explore, Elsewhere, Project) label navigation regions and are not headings.

**Outline per page.** Taken from the heading audit of 20 November 2026. The style is in brackets; "sr" means present for assistive technology and not drawn.

| Page | `h1` | `h2` | `h3` |
| --- | --- | --- | --- |
| Home `/` | Cardano Voltaire Governance & Treasury Explorer (`title-2xl`) | Governance Outlook (`title-sm`); Are you a DRep? / Your delegation / Your profile (`title-sm`); Recent activity (`title-lg`); Learn (`title-lg`); On GovTool (`title-sm`) | Under Learn: About DReps, CIP-1694 (`title-md`). Activity rows are list items |
| About DReps `/dreps` | About DReps (`title-xl`) | The five sections (`title-lg`) | None. Step numerals are not headings |
| CIP-1694 `/learn/cip-1694` | CIP-1694 (`title-xl`) | The source's second level (`title-lg`), plus Ongoing workstreams and History of the conversation | The source's third level (`title-md`). The source's fourth level stays `h4` (`title-sm`): rule 3 |
| Not found, unknown DRep ID, could not load | Page not found / No DRep with this ID / We could not load this page | None | None |
| Loading states | The real title as soon as it is known; until then an sr `h1` naming what is loading | | |
| Directory `/dreps/list` (spec 05) | DReps (`title-xl`) | Governance figures (sr); Filters (visible on the rail at 1536 px and as the sheet's title below 1024 px, otherwise sr); Results (sr; the count is status text) | Below 1024 px each DRep card's name; "No DReps match" |
| DRep profile, Profile tab (spec 06) | The DRep's name, from the layout, the same on all five tabs (`title-xl`) | Is this your profile? (ownership band, `title-sm`); Profile (sr, the tab's name) | Objectives, Motivations, Qualifications (`title-md`); side: Voting record, Treasury withdrawals that passed, Links, Where this comes from (`title-sm`). Text written by the DRep: `h4` down |
| Timeline tab (spec 07) | The DRep's name | Timeline (sr) | Each epoch group, "Epoch 594" (`title-sm`); side: Reading this timeline, Activity in numbers. Entries are list items with a linked title |
| Votes tab (spec 07) | The DRep's name | Votes (sr) | Each governance action's title (`title-sm`); side: Voting record, Where this comes from. "Tally so far" is a group label |
| Delegators tab (spec 06) | The DRep's name | Delegators (sr) | None; a table with header cells |
| Notes tab (spec 08) | The DRep's name | Notes (sr) | Each note card's title, containing its link (`title-sm`); side: About notes, Notes in numbers |
| Voter overview `/voters/[voterId]` (spec 06) | The stake address, shortened, the full value in its accessible name (`title-xl-mono`) | This is your voter page (own page only); Overview (sr) | Delegates to, Delegation history (`title-md`) |
| Voter Impact (spec 07) | The stake address | Votes this delegation counted in (visible, `title-md`; it names the tab) | Votes by type of action, By DRep, Treasury withdrawals that passed, Where this comes from, each action card's title (`title-sm`) |
| Single note (spec 08) | The note's title (`title-xl`, 28 px at 375 px as on every other page). When the reader may not read it: "This note is for delegators", never the title | Attachments, Links, Tags (when present); Responses (8) (`title-md`); side: Who can read this, Manage this note (`title-sm`) | None from the page. Note text: the author's headings, `h4` to `h6`. Each response is an article named by its writer, not a heading; headings inside a response are `h4` to `h6` |
| Write a note, Edit note (spec 08) | Write a note / Edit note | Problems to fix (the error summary, which takes focus); Before you publish / Before you save (side, `title-sm`) | None. Fields are labels. Preview is a tab panel named by its tab; inside it the title is styled text, not a second `h1`, and the text renders `h4` down |
| Edit profile, Review and publish (spec 06) | Edit profile / Create profile; Review and publish | Identity, Your statement, Links, Advanced metadata; Check your changes, Where to host the metadata (`title-md`); side: Public by design (`title-sm`) | None |
| Budget proposals list and proposal page ([spec 09](09-budget-proposals.md), which states its own outline) | Budget proposals; on a proposal page the proposal's name | List: Intersect budget cycles (`title-sm`), Cycle figures (sr), Filters, Proposals (sr, with the count). Proposal: its body sections and Comments (`title-md`); side cards (`title-sm`) | List: each proposal card's title (`title-sm`). Proposal: none from the page; the proposer's text and comments are `h4` down |
| Dialogs, all (spec 04, section 3) | None | The dialog's title (`title-sm`) | Step titles inside a multi-step dialog (login file steps 1 to 3) |
| Menus and popovers (account, notifications, filters sheet) | None | Their title, if they have one | |

Not verified against the boards: how Attachments, Links and Tags are drawn on the note boards (they are not in a title style today). The boards need no new headings drawn for this rule, since the tab headings are not drawn. The layer names and the style links were written at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): 7,062 heading layers are named with their level, `h1 / …` to `h4 / …`, on pages 08 to 10 and 12 to 18. What was left unnamed is listed in section 11.2; the scoped layer-name debt is closed at revision 1933 under [#406](406-design-cleanup-completion.md). This does not change the written heading hierarchy or establish screen-reader behavior.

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
| Large desktop, 1536 px (**decided**, see below) | 12 | 48 px | 24 px |

Content is capped at 1200 px below 1536 px and at 1440 px from 1536 px. Layouts reflow between these widths with CSS; nothing depends on detecting a device, which is how the current header and timeline switch today.

**Decided by Darlington on 19 November 2026: the large-desktop tier is 1536 px, and it applies to every page.** His words: "1536px is godd", then "Yes, every page should get 1536". The tier was proposed with [spec 08](08-notes-and-publishing.md), section 5.4, when he asked for the list of notes in two columns on large desktop and no width above 1280 px existed.

| | |
| --- | --- |
| Starts at | A viewport of 1536 px. 1536 continues the series already in use (768, 1024 and 1280 px are Tailwind's `md`, `lg` and `xl`; 1536 px is its `2xl`), so the build needs no custom breakpoint |
| Grid | 12 columns, 48 px margins, 24 px gutters; content up to 1440 px, centred. One column is 98 px |
| Below it | From 1280 to 1535 px the page keeps the 1280 px layout and the 1200 px cap, so a 1440 px laptop gets the desktop layout with wider margins |
| Above it | Content stays 1440 px wide and centred; only the margins grow. Nothing is drawn above 1536 px |

Rules that hold on every page at this tier. Each screen's own rule is in an "At 1536 px" subsection: sections 4.1, 5.1, 6.4 and 7.1 here, and specs [04](04-wallet-and-ownership.md) (3.1), [05](05-drep-discovery.md) (6.1), [06](06-profiles-and-metadata.md) (10.1), [07](07-activity-and-governance.md) (11.1) and [08](08-notes-and-publishing.md) (5.4 and 12.1).

1. **The 1280 px layout is not stretched.** Each screen says what the extra 240 px are for: more columns of a table, a side column, two columns of cards, a second pane, or margins round a column that keeps its measure.
2. **Running text is never wider than at 1280 px.** A reading column stays at most 720 px. Measured on the boards, that column sets 16 px body text at about 95 to 108 characters a line, at 1280 and at 1536 px alike. That is longer than the 65 to 75 characters usually aimed for; this tier does not make it longer and does not shorten it, because a narrower column at 1536 px than at 1280 px would make the text reflow narrower as the window widens. Bringing the measure into that range (a column of about 520 px, or larger body type) is a change to the 1280 px design and is listed as open in section 11.
3. **Dialogs, menus and dropdowns do not grow.** They keep the widths of specs 03 and 04 and stay centred or anchored as before.
4. **Reading order is source order.** A side column or second pane comes after the main column in the document, so keyboard and screen-reader order are left column first, then right. Where cards stand in two columns they fill row by row.
5. **Other states inherit.** At 1536 px the default state of every screen is drawn in English and light, and in dark for the main screen of each Penpot page. Loading, empty, error, stale, signed-in and owner states and the five other languages take the same layout; where a state would lay out differently it is said in the subsection.

Penpot: the grid is on [`Foundations — spacing, radius and grid`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7ea5c827-a84b-421a-8f26-4df44445b5c9&board-id=b12675e5-c8fe-4149-a370-f65e2f97ca27) on page `05 Foundations`. The 1536 px boards are the last boards on each page and their names end in `— 1536 — light` or `— 1536 — dark`.

**Tokens.** The entries for the tier are:

```json
"breakpoint": { "wide": { "$type": "dimension", "$value": "1536px",
  "$extensions": { "io.1694.grid": { "columns": 12, "margin": "48px", "gutter": "24px" } } } },
"layout": { "content-wide": { "$type": "dimension", "$value": "1440px" } }
```

They are in the design-side copy of the token file that the Penpot generator reads. **[`assets/tokens.json`](assets/tokens.json) in this repository is not changed by this document, on purpose:** `frontend/src/tests/lib/designTokens.test.js` asserts that the committed `frontend/src/assets/styles/tokens.css` is exactly what `frontend/scripts/generate-tokens.cjs` produces from that file, and the generator writes one CSS variable for every breakpoint and layout entry. Adding the two entries here without regenerating the CSS would fail that test on `release/2.0.0`, and regenerating it is application code, which a design document does not touch. The two entries and the regenerated CSS belong in one build change (proposed with this document as a small ticket after [#246](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/246)).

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

### 3.1 Info bubble

Asked for by Darlington on 19 November 2026: "We probably need to introduce the idea of a global info bubble for use around the site to explain things, like our new sum of budget their past dreps aproved vs not approved." One component, used wherever a figure or a term needs a sentence or two that would crowd the page. First used on the treasury cards of spec 06, section 15.4 and spec 07, section 16.4; boards [`Impact: explanation open — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=bdec75ef-f7bc-55fb-954f-8111803b5b3d) and [`Profile: explanation open — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=88d1fe23-9740-59f3-9b95-ea82a2d692e3). Drawn at Penpot revision **1240**. It is drawn on those boards and is not yet a variant in the shared library (section 8): the pass of revision 1693 redrew its icon and did not add it, so it is still owed to a library pass.

1. **The button.** The Lucide `info` icon, **20 px**, secondary text colour, in a 24 px button with a 44 px target, at the end of the heading or label it explains. **Decided by Darlington, 21 November 2026**: "Lets try 20", asked whether this one icon could be 18 px. The icon is 20 px, one of the three sizes of the Icon component, which stay 16, 20 and 24 px with no exception for this icon; Darlington looked at it as drawn and confirmed it on 22 November 2026 ("looks good"): 20 px stands. The 24 px button and the 44 px target do not change: a 20 px icon leaves 2 px a side in the button, and the target already meets the 44 px rule. It is drawn at 20 px in the 24 px button on all 66 info buttons of pages 12, 15 and 16 since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)); none is 18 px. Looking at the size again now that it is drawn is an open check for Darlington (section 11.2). Its accessible name says what it explains ("About these amounts"), not "Info".
2. **The bubble.** A panel at most 320 px wide, anchored under the button and kept inside the viewport: a short title, one to four sentences of plain text, and Close. Raised surface, control border, 8 px radius. No links out, no form controls, no images.
3. **Behaviour.** It opens on click, tap, Enter or Space, never on hover alone, so it works by touch and by keyboard. It closes on Close, Escape, a click outside, or a second press of the button; Close and Escape return focus to the button. An outside click keeps focus on the clicked control; opening another bubble keeps focus in the newly opened interaction. The button carries `aria-expanded` and `aria-controls` referencing the panel ID; the panel is labelled by its title. Opening moves focus into the panel so its explanation and Close button are reachable; focus is not trapped. One bubble is open at a time.
4. **What belongs in it.** A definition or a counting rule. Anything a reader needs in order to act, a warning, or an error is on the page, not in a bubble.
5. Below 768 px the panel takes the width of its card.
6. Build it once on the UI SDK popover and reuse it; the text comes from the message files.


## 4. Shell

Drawn on Penpot page `07 Shell`, once per theme.

| Part | What is drawn |
| --- | --- |
| Header, 1280 px | Logo on the left; DReps · Proposals · Analytics · Pulse · Learn centred in the space between, Learn with a chevron because it opens a menu of its pages (About DReps, CIP-1694, Constitution); four icon-only buttons on the right: language, theme, notifications, wallet. Each opens a dropdown under it. The wallet icon takes the primary colour once a wallet is connected, and shows a spinner while connecting. Notifications show the unread count |
| Header, 768 px | As 1280 px: logo, centred navigation, the same four icons |
| Header, 375 px | Logo, notifications, wallet, menu button. Language and theme are in the menu |
| Mobile menu, 375 px | Signed out: navigation in 48 px rows with the current section marked (DReps, Proposals, Analytics, Pulse and the three Learn pages, each on its own row), language, theme, Connect wallet, external links. Signed in: notifications with the unread count, navigation, the connected wallet, account items, Sign out / switch wallet, language, theme |
| Language menu | English, Deutsch, Kiswahili, Tiếng Việt, 日本語, 简体中文, each in its own name |
| Wallet dropdown | Not connected: the network label and one **Connect wallet** button. Connected: the wallet and the network label at the top; My DRep profile, Claim or edit profile, Write a note, My voter page; **Sign out / switch wallet** set apart below a divider. Replaces the owner side bar (D8). Both changed by the decision of 21 November 2026 and are drawn so since revision 1693 (section 4.3) |
| Theme menu | Light, Dark, Match system, with the current choice marked |
| Keyboard | A "Skip to content" link as the first Tab stop, and a navigation item shown with the focus ring. Order: skip link, logo, navigation, language, theme, notifications, wallet |
| Notifications dropdown | Signed in with read and unread items (each with its subject, time and epoch), all read, loading, could not load with retry, signed out. Close in the header; "Mark all read" as a text button in a footer row |
| Breadcrumbs | Links, with the current page as plain text |
| Header in six languages | The 1280 px header with the navigation labels in each language |
| Footer, 1280 and 375 px | Stacked logo with a one-line description, Explore, Elsewhere (external, marked ↗), Project. Dark in both themes, on the dark `surface.sunken` with a `border.subtle` outline so it stays distinct from a dark page |

The navigation rows of this table are superseded by the decisions of 19 and 20 November 2026 in section 4.2, which were drawn on the budget boards under [#245](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/245) and on every other page under [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367), at revision 1693. The Wallet dropdown row and the sign-out row of the Mobile menu row are written as decided on 21 November 2026 (section 4.3) and are drawn so since revision 1693.

Behaviour:

- The selected navigation item is marked by an underline and weight.
- The header switches to the menu button below 1024 px.
- The language and theme switches show the current choice as text. A first visit follows the browser language and the system theme; the choice then persists. An unsupported language falls back to English.
- Unread notifications are marked with the word "Unread", a dot and a bold subject, with no tint. The sunken tint is kept for structure (table header, loading placeholders) and for the selected menu item. A coloured stripe is used for alert severity only.
- Icon-only buttons (Language, Theme, Notifications, Wallet, Menu, Close) carry a name for assistive technology and a tooltip.

Open points:

- **Copy.** All text on these boards is working copy. The German, Swahili, Vietnamese, Japanese and Chinese text is draft translation awaiting community review.
- **Footer wording.** Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): the line under the logo is the home page title, as section 5 states and as drawn; the footer's links are those of section 4.2; the "Project" links stay as drawn, and one whose destination does not exist when the footer is built is left out instead of linking to a placeholder (section 11.0a, row 5).

### 4.0 Home icon in the navigation

**Superseded on 22 December 2026 by section 4.2b**: the Home icon leaves the header and Home is no longer the first phone row. The text below records the November decision.

Asked for by Darlington on 19 November 2026: "Lets add a home icon to the top menu for people that may not know they can click the logo". Drawn at Penpot revision **1240** on every board with the desktop header, and on both Shell boards.

1. From 1024 px the navigation starts with a home icon (Lucide `house`, 20 px, 44 px target) before DReps. It is a link to the home page with the accessible name "Home". The logo stays a link to the home page as well.
2. On the home page the icon is the current item: primary text colour and the 3 px underline of the other items, with `aria-current="page"`. Elsewhere it is in the secondary text colour, like the other items.
3. Below 1024 px the header has no navigation row. **Home** is the first row of the mobile menu, above DReps, with the home icon (the same Lucide `house`) and the text "Home" (**decided by Darlington, 21 November 2026**: "On mobile lets add the icon and text 'Home'"; this replaces "as a word"). Its accessible name is "Home", said once, and it is the current row on the home page. Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): one mobile menu is drawn for every page, and its first row is Home, with the icon and the text, above DReps. It is on `Proposals: navigation menu open` at 375 and 768 px in both themes (page 18) and on both mobile menus of each Shell board (page 07).
4. The centred navigation is 52 px wider; the narrowest free space beside it at 1280 px is 191 px a side (Swahili), measured at revision 1693 with the Proposals menu's chevron in the header. This item said 201 px until then.
5. On the boards the icon is drawn from straight segments to match Lucide's `house`; the build uses the icon set (UI Build 0.5).


### 4.1 At 1536 px

Boards [`Shell — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b3089c9e-fe89-4d61-938d-2f3ff13e6c7e&board-id=eb2b67a5-80bf-428e-aa03-564fc374cfb8) and [`Shell — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b3089c9e-fe89-4d61-938d-2f3ff13e6c7e&board-id=c82dfce7-16bc-4401-9ff3-aaf80aabf194): each gains a last section, "Large desktop, 1536 px", with the header signed out and signed in and the footer. The two boards were widened from 1360 to 1616 px to hold it, and the dark board moved right on the canvas.

| Part | Rule at 1536 px |
| --- | --- |
| Header | The same parts and the same 72 px height. The logo starts and the wallet button ends at the 48 px margin, so the bar's content is 1440 px wide. The navigation stays centred in the space between the logo and the icons; it does not spread. Nothing is added to the bar |
| Dropdowns and menus | Language, theme, notifications, wallet and the Learn menu keep their widths and stay anchored to their control. Not redrawn at this width |
| Footer | The same four blocks, each a quarter of the 1440 px content (the 1280 px footer divides 1200 px the same way); the closing line runs the full width |
| Breadcrumbs | Start at the 48 px margin |
| Below 1024 px | Not affected: the mobile menu is a narrow-width part |

### 4.2 Navigation: Proposals as a menu, footer links and the mobile menu

**The top navigation and mobile menu rows were amended on 22 December 2026 by section 4.2b.** Proposals stays a menu and the footer rules are unchanged, except that Notes, once its gate opens, is also in Explore and the phone menu.

**Decided by Darlington, 19, 20 and 21 November 2026.** The design was drawn on the budget boards (page 18 and the budget boards of page 12) under [#245](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/245) and on every other page, page `07 Shell` included, under [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) at Penpot revision **1693** (the last paragraph of this section; section 11.2). Build tickets [#256](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/256) (header) and [#258](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/258) (mobile menu) follow it.

| Part | Decided |
| --- | --- |
| Top navigation | **Proposals is a menu** ("#245 should carry Proposals as a menu") with two items: **Off chain** and **On chain**. The other items are unchanged |
| Off chain | `/cardano-governance-proposals`, the budget proposals list. The old `/proposals` redirects to it, and an old `/proposals/<id>` to the matching proposal page ("yes redirect") |
| On chain | `/cardano-governance-actions`, the governance action list ([#361](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/361)). One governance action is at `/cardano-governance-actions/<governance action id>` |
| Footer | Two links, labelled **Off-chain proposals** (`/cardano-governance-proposals`) and **On-chain actions** (`/cardano-governance-actions`) ("Off-chain proposal and on-chain actions works", 20 November 2026); the menu items under Proposals in the top navigation stay "Off chain" and "On chain". Plus two **footer-only** links that are never in the header: **MBOs & Groups** (`/cardano-mbos-groups`) and **Cardano Entities** (`/cardano-funded-entities`). In the Explore column, **Notes** (`/dreps/notes`): the global Notes page, with notes from all DReps ([spec 08](08-notes-and-publishing.md), section 3.1). It is linked from the footer and from nowhere else (**decided 21 November 2026**: "linked and design page, link goes in the footer only"); the label "Notes" and its place in Explore are this document's. Its design is owed: [UI/UX 20](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/392) |
| Mobile menu | **Home** first, with the home icon and the text "Home" (section 4.0, item 3; decided 21 November 2026). Then the top navigation items, then the footer-only links (MBOs & Groups, Cardano Entities) below them in a visually secondary treatment ("mobile menu carry the footer menus but below the top menus and different treatment for top menus"). **Notes is not one of them**: its link is in the footer only, so neither the header nor the mobile menu has an entry for it |

The header and mobile menu rows of the table in section 4 were written before these decisions; where they differ, this section governs.

**As drawn at revision 1693** ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)):

1. **Header.** From 1024 px every Header variant draws Proposals with a chevron, and the menu under it holds Off chain and On chain. On the Shell boards the open menu is a new variant of the Menu component, `items=2, selected=none`, in each theme.
2. **Footer.** Explore reads, in this order: DReps, Off-chain proposals, On-chain actions, Analytics, Pulse, About DReps, CIP-1694, Notes, MBOs & Groups, Cardano Entities. Notes is on all 947 Footer copies in the file and on the 12 Footer main components, in the six languages. No header and no mobile menu has a Notes entry.
3. **Mobile menu.** One menu for every page: Home first (section 4.0, item 3), then the top navigation, where Proposals and Learn each open to indented rows, then the footer-only links under the label "More on 1694.io".
4. **The library variants were not swapped.** The pass redrew every Header and Footer variant in place instead of moving each copy to the variants named ", Proposals menu" and ", 2.0 links", because the swap would have left the older variants with no copy and the writer does not delete components. Each older variant and its newer pair now draw the same thing. No copy in the file is without the Proposals menu or the 2.0 links, and the library holds duplicate variants: removing them is owed to a library pass (section 11.2). **#406 update:** the duplicate-pair debt is now addressed at revision 1873; see [the #406 completion record](406-design-cleanup-completion.md). This paragraph records the earlier pass.
5. `Navigation: today and with the Proposals menu` (4 boards, page 18) keeps its name and now reads "On every page: the Proposals menu closed, then open".

### 4.2a Global footer contribution row

**15 December 2026.** On every page, place a second row **after** the logo and navigation and **before** the closing independence statement. Preserve the conditional Notes link, external link behavior, link order and exact independence copy. The three actions below are available signed out, without connecting a wallet or signing in to GitLab. They belong in the shared Footer, not the header, mobile menu or individual page bodies.

Under **Get involved**, show three metric cards. Each has a headline figure, a labelled breakdown and one visible CTA button at the bottom. Show the figures without opening the actions. Penpot values illustrate layout only.

1. **AI translations.** Show **6 supported languages** from the site’s enabled locales and “English is the source language.” Under **Approved reviewers**, show a separate count for Chinese (Simplified), German, Japanese, Swahili and Vietnamese. Count distinct Weblate accounts with active reviewer approval for this project in each target language. A reviewer can count once in each language they review. Exclude pending signups and revoked approvals.

   **Sign up to verify AI translations** opens the signup form. Ask for their Weblate username and a target language (use the same five labels and [Weblate locale mapping](../../../frontend/scripts/weblate/reviewers.mjs) as the counts). Offer [registration](https://translate.2lovelaces.com/) to newcomers and point to [the existing review process](../../translating.md). English is the source language. Save the signup privately and confirm receipt, including on repeat submissions without revealing who already registered. Signing up neither grants publishing rights nor marks any translation verified.

2. **Sponsorship wallet.** Lead with the balance in ADA and **Current balance · Cardano mainnet** (substitute the active network). Read the on-chain balance of the network-specific platform wallet in [#575](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/575), not the visitor’s wallet or the Cardano Treasury. Under **Confirmed transactions · All time**, show **Free transactions sponsored** and **Fees covered** in ADA. Match sponsorship records to confirmed transactions on that network. Count each transaction hash once and sum only the fees the platform actually paid for those transactions. Exclude pending, failed and rolled-back transactions, donations and maintenance transfers. Never infer fees from balance changes.

   **Donate to 1694.io** explains that donations cover platform fees and maintenance. Show the network and full copyable receiving address; if the address cannot be verified for this network, do not offer it. On network change, immediately clear the old address and copy confirmation, disable copy and ignore late responses from the previous network. Re-enable copy only for the owner-confirmed destination on the active network. If clipboard access fails, keep the verified address selectable for manual copy. This is separate from adding a donation to a vote.

3. **Help shape 1694.io.** Show what the project is doing over the last 90 days: new features, fixes and work in progress or in review, a chart of changes finished each week, and the three latest changes under **Just shipped**, each marked New or Fixed. Under **From visitors**, show how many reports and requests visitors have sent so far, and how many are open and closed. Count only distinct submissions with confirmed GitLab issue creation, not the project backlog; a reopened issue moves back to Open, and closed does not imply a fix. End with the report button, **See what we're building** (`/roadmap`) and the date the project figures were updated. The button and visitor totals work without the project figures. The figures come from public project data read without a token ([#819](../819-building-page-and-reports.md)).

   **Report a bug or request a feature** opens the shared side drawer, the same one as the button on `/roadmap`. The person chooses Bug or Feature, writes a short summary and answers two guided questions, the second optional. Suggest similar public open work under **Is it one of these?**. The page address is optional and filled in with the current path only, never its query or fragment. Say before submission: “Your report goes privately to the 1694.io team. We review it first and may then make the report public, never your email.” The email may be blank. If provided, validate it and store it privately against the submission for follow-up only, never in the GitLab payload, browser URL, analytics or logs. Verify the address before sending status updates and allow people to stop them. Submission and the on-screen receipt do not depend on email delivery or verification. Do not copy wallet or account details into the report. Closing the drawer keeps the draft and returns focus to the button used.

**Metric availability and privacy.** Refresh aggregates on the backend. Return only public counts, amounts, network, freshness and availability to the cards, never reviewer identities, report content, contact information or transaction histories. Show the full address balance, not just spendable sponsorship inputs, with its last check time and a refresh action. Distinguish loading, confirmed zero, stale data with its last check time, and unavailable data with retry. Never substitute zero for missing data or show a partial history as an all-time total. Clear network-specific figures on network change. Keep unaffected figures and actions usable if a source fails.

The 1694.io backend validates and rate-limits submissions. Only the server holds GitLab and Weblate credentials. It creates **one** confidential issue in `voltaire/www.1694.io` for either report type, neutralizing mentions and quick actions in user text. Return the issue number after GitLab confirms creation, and a link only once the team has made the issue public. A hidden field, a signed form token, a limit on links and a Cloudflare Turnstile check verified by the server run before anything is saved or counted. Turnstile loads only when the drawer opens; if it cannot be reached, keep the draft, offer retry and never skip the check. Prevent duplicate writes on double-click or retry; if the outcome is uncertain, check the original submission before resending. On a recoverable error keep the draft, explain what happened and allow retry.

**Check the shared component** at 1280 and 1536 px (three columns) and 375 px (one stack in the same order). Keep the fixed dark surface in both themes. In all six locales, allow labels, balances and addresses to wrap without clipping. Match keyboard order to reading order, return focus to the trigger on dismissal, associate errors with fields and announce copy, submission and failure states. A failed balance lookup must not block signup or feedback.

#### 4.2a.1 Design sources and handoff

- **Published Penpot library r48:** [02 Footer / Light](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=ab3a8046-4d50-817c-8009-01b72e8ab66c&page-id=246faee5-7fdc-5349-a236-6a7b593804a6) and [02 Footer / Dark](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=ab3a8046-4d50-817c-8009-01b72e8ab66c&page-id=3ea69902-d4eb-566a-8692-b5f441dce0a3), each with 375, 1280 and 1536 px examples.
- **07 Shell r21:** [Shell examples](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=ab3a8046-4d50-817c-8009-0183fe1d8c80&page-id=b739f9d0-ec78-44f6-9952-85b60017600a) use those six shared Footer components. The [07B journeys](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=ab3a8046-4d50-817c-8009-0183fe1d8c80&page-id=dfbd48d1-5d9e-5c19-ba41-d17b48566875) are standalone interaction examples in light and dark at 375 and 512 px. Their figures, receipts and address are fixtures, not live values or a destination for funds. Use the fixed dark footer for the actual row, not the journey entry board’s light background.

Use the shared Footer, Button, Field, Select, Modal and Alert patterns and the Shell’s semantic colour roles (section 2.1; shared library inventory in section 8). Use UI SDK for dialog, select and focus behavior as required by the frontend conventions. Desktop cards have equal widths, with the three buttons aligned at the bottom. Let the whole CTA label wrap, not truncate.

| State or journey | Drawn in these revisions | Implementation and review expectation |
| --- | --- | --- |
| Sample metrics | Library and Shell, both themes; three equal cards on desktop, stacked on mobile | Preserve navigation, then contribution row, then the independence statement. Mark sample figures in design evidence; never ship fixtures as live figures. |
| Translation signup | CTA → language and Weblate username → receipt → return | Link newcomers to Weblate registration. On a recoverable failure, keep both fields and offer retry. A receipt does not imply reviewer approval. |
| Donation | CTA → example balance and address → copy confirmation; separate unavailable board → Retry | Put the network next to both balance and verified address. Do not copy a placeholder. Announce real clipboard success only. |
| Feedback | CTA → drawer with guided questions and optional private email → receipt → return | Use the exact privacy notice above; the r48/r21 boards still show the older public form. Blank email still gets a receipt without inbox instructions. The receipt shows the number, and a link only when the report is public. |
| Loading, confirmed zero, stale and partial availability | Not drawn as distinct row variants in r48/r21 | Use per-metric states rather than a single error for the row. Preserve one primary CTA per card; retry is secondary and scoped to the failed source. |

**Row-state design examples** (fixtures, not live values):

| Scenario | What the visitor sees |
| --- | --- |
| Confirmed zero | `0 ADA` with network and check time; `0` approved reviewers only for languages that return confirmed zero; `0 reports or requests so far` only when the complete dataset is confirmed empty. |
| Partial source failure | The wallet headline says “Balance unavailable” beside its network, with “Retry balance”. Confirmed sponsorship totals, translation and feedback figures stay visible if their sources succeeded. All three actions remain reachable; only address copy depends on a verified address. |
| Refresh or stale data | No prior value: show a loading state instead of a number. Prior value from the same network: identify it as stale with the last successful check time. On network change, clear the old network figures immediately. |

**Submission recovery.** Keep visitors on the relevant form with their inputs. For a known retryable failure, show an inline alert and return focus to the error summary or first invalid field as appropriate. For an uncertain feedback outcome, show “We're checking whether your report was received” and check the original submission rather than asking the visitor to submit again. Show the receipt only after GitLab confirms creation. For signup, confirm private receipt once the request is recorded, without a GitLab link or any indication of prior membership. Use the shared error pattern for either path; the pinned Penpot workflow boards show success and wallet retry, not submission failure.

**Open design checks for #684.** Add confirmed-zero and partial-failure rows and failed signup and feedback examples in Penpot. Render the library and Shell examples at all three widths in both themes with long labels. Walk each CTA from the row through success and recovery, including a network switch while Donate is open and a delayed response for the old network. Record the revisions and results before approval.

**Build sequence:** [#685 — responsive footer cards](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/685) owns the shared `Footer` placement and responsive UI; [#686 — translation community](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/686), [#687 — wallet metrics](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/687) and [#688 — feedback](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/688) own the three data and action paths; [#689 — private follow-up](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/689) owns email verification and updates. This design handoff makes no runtime changes.

### 4.2b The Explore menu

**Decided by Darlington, 22 December 2026**, from five clickable prototypes: "remove pulse from the main menu and move it to the new mega menu", then the Pulse spotlight version "with all of our on site links", with icons and the bottom shadow reduced by 80%. "The mobile version should be very mobile friendly. Open and close animation should be very smooth." Where this section differs from sections 4, 4.0 and 4.2, this section governs.

| Part | Rule |
|---|---|
| Header, from 1024 px | Logo, then DReps, Proposals (menu), Analytics, Explore (menu). Pulse, Learn and the Home icon leave the bar and are in Explore; the logo still goes home |
| Explore panel | Spans the header it opens from. A Pulse card, then four columns: DReps; Governance & voting; Analytics; Records & learn. A strip below holds Home, Your record and My donations. Every link has an icon. The shadow is `0 24px 48px` black at 8% |
| Pulse card | The three newest entries of Home's Recent activity (section 5.4), read when the panel opens and shared with Home's cached read, so its ₳ 500 delegation floor applies. Times are always relative. If the read fails the card says so and still opens Pulse |
| Notes | Follows the footer's `NOTES_FOOTER_ENABLED` gate: absent from Explore until that gate opens |
| Phone menu | A sheet from the end edge, full width up to 440 px. Pulse first, then the same groups as an accordion with one open at a time, starting at the current page's group. Rows are at least 56 px. Connect wallet stays pinned at the bottom while signed out. Swipe, Escape, the backdrop or Close dismiss it |
| Motion | The panel fades and settles 10 px in 320 ms and leaves in 160 ms. The sheet and its groups slide. With reduced motion nothing slides |
| Source | `frontend/src/components/layout/explore.ts` is the one list of destinations, labels and icons for both menus |

### 4.3 Wallet dropdown: one Connect wallet button, and "Sign out / switch wallet"

**Decided by Darlington, 21 November 2026**, asked whether the signed-out wallet dropdown should hold one "Connect wallet" button and the network label: "One connect button, signout should in the in the connected wallet / user preference dropdown, Should say signout/switch wallet."

| Part | Decided |
| --- | --- |
| Signed out | The wallet button's dropdown holds the network label and **one Connect wallet button**. It does not list the wallets found and has no link for newcomers: Connect wallet opens the sign-in dialog, which lists the wallets and has the state for a browser with none ([spec 04](04-wallet-and-ownership.md), section 4). The Preferences row under the button stays, as drawn ([spec 04](04-wallet-and-ownership.md), section 15.1). There is no sign-out row here |
| Signed in | The last row of the connected wallet and preferences dropdown reads exactly **Sign out / switch wallet**, set apart below a divider. It replaces "Sign out", which replaced "Disconnect" on 17 November 2026. **A session signed in with a login file keeps "Sign out"**, since there is no wallet to switch (decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); [spec 04](04-wallet-and-ownership.md), section 10; section 11.0a, row 1) |
| What the row does | It ends the session and returns the header to the signed-out state. From there Connect wallet signs in with another wallet. That is the whole of "switch wallet": there is no separate switch flow ([spec 04](04-wallet-and-ownership.md), section 10) |
| Mobile menu | The signed-in menu's sign-out row carries the same label, "Sign out / switch wallet", and "Sign out" for a login file. Signed out, the menu has the one Connect wallet action it already had |
| Boards | Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)). **Signed out**, on both Shell boards of page `07 Shell`: the line "No wallet connected", the network label, one Connect wallet button and the Preferences row; no list of wallets and no link for newcomers. **Signed in**: "Sign out / switch wallet" is the last row of the connected dropdown and of the signed-in mobile menu on the Shell boards, and of the three wallet variants on all 16 `Account menu` boards of page `13 Wallet and account`, the translated ones included; the login-file variant keeps "Sign out". **Fit at 375 px:** the narrowest row is 234 px wide; the German label "Abmelden / Wallet wechseln" measures 203 px and the Swahili "Ondoka / badilisha pochi" 179 px. The Japanese label was shortened to "サインアウト / ウォレット切替" to fit. All five translations are unreviewed drafts |

Build tickets: [#257](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/257) (the dropdown), [#258](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/258) (the mobile menu) and [#281](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/281) (the account menu variants).

## 5. Home

Penpot page `08 Home`. Route `/`. One board per width, theme, state and language, each at its real width. Changed on 17 November 2026 to Darlington's direction: title, Governance Outlook, order of the regions, seven activity rows with delegations, GovTool branding.

Job: tell a visitor what 1694.io is and get them to a DRep. Primary action: search. Reading order: what this is, search, the governance figures, what to do if you are a DRep, recent activity, where to learn, what happens on GovTool.

| Region | What is drawn | Rules |
| --- | --- | --- |
| Opening | Title "Cardano Voltaire Governance & Treasury Explorer", the page's `h1`, in `title-2xl`, one sentence, search field with a Search button, and two links: Browse all DReps, What is a DRep? | Search is the only primary button in the page body (**confirmed by Darlington, 21 November 2026**: "Yes, search stays the only primary"). The same field and button stack at 375 px. The title is also the line under the logo in the footer |
| Governance Outlook | Four items on ruled lines, then the source, the epoch and time of the last update, and a View analytics button that goes to `/analytics`, the Treasury tab of Analytics (section 6.3) | Beside the opening at 1280 px, under it below 1024 px. A figure that does not fit beside its label goes on the line under it |
| – Active / registered DReps | "812 / 1,204" with one bar showing the active share and its percentage | |
| – Voting power | The total, one stacked bar, and three figures: delegated to DReps, always abstain, always no confidence | Amounts are shortened to two decimals with a unit (₳ 5.21B, ₳ 212.46M). Each part has a square mark in its bar colour and its percentage, so colour is not the only cue |
| – Live / total governance actions | "7 / 63" | No chart. **The live number is coloured and pulses faintly** (section 5.2) |
| – Withdrawn / In Treasury | "₳ 312.40M / ₳ 1.68B" | No chart |
| DRep band | Visitor: "Are you a DRep?" with Claim your profile. Connected: who you delegate to, with View their timeline and Change DRep. Owner: your profile's status, with Edit your profile and Write a note | One band, three variants; never two at once. Sits above recent activity. On the connected and owner boards the band's second button is drawn as the secondary variant since revision 1693, so that Search is the only primary button on every Home board (section 11.2) |
| Recent activity | The seven latest votes, notes and delegations of the whole site, **in the timeline presentation of a DRep's profile** (decided by Darlington, 29 November 2026; section 5.4): epoch groups, the date column and rail, and the Timeline's own vote, note and delegation entries, each naming its DRep. Ends with See all activity, which goes to `/cardano-governance-pulse`, the live Pulse page (section 6.3; design in [#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273)) | The entries are the ones of [spec 07, section 4](07-activity-and-governance.md#4-timeline), not a second design. **Delegations under ₳ 500 are not shown here** (decided 21 November 2026; section 5.3, row 1). Names wrap to two lines before they truncate. Below 768 px the date and time sit above each entry. Until revision 2387 this was a card of seven one-line rows (badge, who, on what, when); that form is replaced |
| Learn | Two cards: About DReps, CIP-1694 | The CIP card says it is a long read in English |
| On GovTool | GovTool's mark and blue palette, what happens there, and a **secondary** button that opens it | The button is secondary, with the external-link arrow ↗, so that Search stays the page's only primary button (**decided by Darlington, 21 November 2026**: "Yes, search stays the only primary"). It is drawn so on all 29 Home boards of page `08 Home` and on the Home boards of page `12 Prototype` since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)). External: the label carries ↗ and a caption names the site and network. The mark is GovTool's `AppLogo.svg` from the IntersectMBO/govtool repository (Apache-2.0); its colours are GovTool's, not library colours |

States:

| State | What changes |
| --- | --- |
| Loading | Figures, bars and rows are placeholders that mirror the real layout; each block says what is loading. Recent activity: "Loading recent activity…", one placeholder epoch heading and three placeholder cards (section 5.4) |
| Error | The Outlook shows dashes and "We could not load the governance outlook" with Try again. Recent activity shows its own message and Try again, in the sunken panel the Timeline uses when it cannot load. The rest of the page stays usable and says so |
| Stale | The source stays; a "Data may be stale" badge, one sentence, the epoch and time of the last update, and Check again. The entries' dates agree with that update, and no epoch carries "Current epoch". **When it shows:** the directory's rule, more than 24 hours since the last successful update or two or more epochs behind ([spec 05, section 7.1](05-drep-discovery.md#71-when-data-is-called-stale); decided 21 November 2026; section 5.3, row 2) |
| Connected, owner | Header shows the connected wallet and the unread count; the DRep band changes as above |

All figures on the boards are sample values.

### 5.1 At 1536 px

Boards [`Home — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=f4602ac9-9ff7-581d-951d-118cd58289b6) and [`Home — 1536 — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=13ed6c46-9e8c-5b39-81e3-a07f1f9d654d).

**What the width is for: a side column.** Recent activity keeps the list and Learn and GovTool move beside it, so the page is one screen shorter and the feed is not stretched.

| Region | Rule at 1536 px |
| --- | --- |
| Opening and Governance Outlook | As at 1280 px: seven columns and five columns of the 12. The title and sentence keep their measure (the sentence at most 620 px); the search field does not grow past 460 px |
| DRep band | Full width, as at 1280 px, above the two columns |
| Recent activity | Columns 1 to 8 (952 px). Epoch groups and entries as at 1280 px (section 5.4). A vote entry does not put the rationale beside the action here: the column is narrower than the 800 px that layout needs ([spec 07, section 11.1](07-activity-and-governance.md#111-at-1536-px)) |
| Learn | Columns 9 to 12 (464 px), starting level with Recent activity: the heading, then the About DReps and CIP-1694 cards stacked instead of side by side |
| On GovTool | Under the Learn cards in the same side column, in its stacked form: mark and title, sentence, full-width button, caption (the form used below 768 px) |
| Order | Source order is unchanged: band, recent activity, Learn, GovTool. The side column is read after the activity list |
| Side column stays in view | Since section 5.4 the activity list is much taller than the side column, so the side column stays in view while the list scrolls (`position: sticky`, 24 px from the top), as the Timeline's side column does. It cannot be drawn on a still board; the standalone prototype shows it (section 11.4) |
| States | Loading, error and stale change the Outlook and the activity card in place, as at 1280 px; the side column does not depend on data. Connected and owner change only the band. Not drawn at this width |

### 5.2 The live count

Asked for by Darlington on 19 November 2026: "on the home page, the total live should be colored and faintly pulsing". Board [`Home — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=ca8a8388-65d7-5b43-8123-28a9b7fb36d1), revision **1240**.

1. In "Live / total governance actions", the live number (the 7 of "7 / 63") is in the success colour and semibold, with an 8 px dot of the same colour before it. The slash and the total stay in the primary text colour.
2. **The pulse** cannot be drawn in Penpot; the board shows the dot with a soft halo. In the build the dot's halo fades between about 0 and 18% opacity and the number between 100% and about 70%, once every two seconds, eased, for two cycles (four seconds) on initial arrival, then stays static. Data refreshes do not restart it. Nothing moves or changes size, so nothing shifts around it.
3. With `prefers-reduced-motion: reduce` there is no pulse: the colour and the dot stay.
4. The pulse runs only when the live count is above zero and the figures are fresh. With 0 live, in the loading, failed and stale states, the number is in the primary text colour with no dot.
5. Colour is not the only signal: the label already says which number is live. The pulse is decoration and is not announced.

### 5.3 Decisions by Darlington, 21 November 2026

Each row is the question put to him and his answer in his words. Neither changes a board: both are rules for the data the page shows.

| # | Question | Answer | Applied as |
| --- | --- | --- | --- |
| 1 | Small delegations: hide those under ₳ 1,000 on home, and group them on Pulse? | "Maybe under 500, and use group them on pulse" | **Decided: ₳ 500.** Recent activity on the home page leaves out a delegation whose amount is under ₳ 500; one of ₳ 500 or more is shown. Votes and notes are not affected. The Pulse page (`/cardano-governance-pulse`, section 6.3) leaves nothing out: it shows delegations under ₳ 500 grouped, not as rows of their own. How the group is drawn belongs to the Pulse design ([#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273)). His answer began with "maybe", so the value is kept in one constant that is easy to change; the activity endpoint takes the minimum as a query parameter ([#262](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/262)) |
| 2 | Stale data on home: the directory's rule, over 24 hours or two or more epochs behind? | "Yes, the directly's rule" (the directory's rule) | **Decided.** The home page calls its data stale by the rule of [spec 05, section 7.1](05-drep-discovery.md#71-when-data-is-called-stale): the last successful update is more than 24 hours old, or the data's epoch is two or more behind the chain's. One shared rule and one pair of constants for both pages. It applies to the Governance Outlook and to the live count of section 5.2 |

**Two floors, not one.** The ₳ 500 of row 1 is the floor for a delegation to appear in Recent activity on the home page. It is a different rule from the stake-change floor on a DRep's timeline, where a delegator's change of stake is an entry only at 1% or more **and** ₳ 1,000 or more ([spec 07, section 16.2, item 4](07-activity-and-governance.md#162-delegation-entries); decided the same day). They are separate constants and neither replaces the other.

### 5.4 Recent activity in the timeline presentation, 29 November 2026

Asked for by Darlington on 29 November 2026: "lets replace the 'Recent activity' on the home page and eventually the pulse page to reuse the timeline presentation from the drep profile page". Boards [`Home — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=ca8a8388-65d7-5b43-8123-28a9b7fb36d1), [`Home — 768 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=6488268c-f554-512e-a54d-925d8dcdb8e2), [`Home — 375 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=61972d90-9fc9-57c2-82ed-e58f628ee42f), [`Home — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=f4602ac9-9ff7-581d-951d-118cd58289b6), [`Home — 1280 — light — loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=1b1cf5dc-22aa-57b3-bcf4-d71088e31eda), [`Home — 1280 — light — error`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=05aed2c4-c79f-5630-a498-70c8315c54ea) and [`Home — 1280 — light — stale`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b74846ca-74d3-5ca1-809b-77dd6cf50c45&board-id=6cd2fbc4-63c2-530f-8b45-0c4cbb5db0e3), revision **2387**. All 29 boards of page `08 Home` carry it, in both themes and the six languages.

The home page built by [#264](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/264) shows the earlier one-line rows. Rebuilding it to this section is later work and waits for the Timeline entries of [#329](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/329), which it reuses; the build tickets were filed on 29 November 2026 (section 11.4).

**What is taken from the Timeline, unchanged** ([spec 07, sections 4, 7.3, 16.2 and 17](07-activity-and-governance.md#4-timeline)):

1. **Epoch groups, newest first.** The rule, the epoch number (an `h3` under the section's `h2`), its date range and "Current epoch" where it applies, from the chain's epoch. An epoch with nothing in it between two shown groups collapses to the Timeline's one line.
2. **The date column and rail** from 768 px, with a mark for each entry. Below 768 px the date sits above each entry.
3. **The entries.** A vote is the compact reference card: "Vote · on chain", the vote, the type and the status as badges, the title (an `h4`), the action ID, up to two lines of the rationale when one is published, View on GovTool ↗ and Rationale and tally. A note is the tinted card with the accent bar: "Note · written by the DRep, not on chain", the title (an `h4`), its first lines and Read note. A delegation is the plain row: "Delegation · on chain", "New delegator", the stake address, the amount with its sign and Voter page.
4. **Could not load** uses the Timeline's sunken panel with a heading, one sentence and Try again.

**What a site-wide list adds:**

5. **Each entry names its DRep**, on a line of its own directly under the origin line: the DRep's name in the label style (14 px, semibold) in the link colour, a link to that DRep's profile. It wraps to two lines and is then cut with an ellipsis; the full name is in the link's accessible name, "View Ada Lovelace (drep1…)". A DRep with no name reads "No name provided" in the secondary text colour followed by the shortened DRep ID in the mono style, and the pair is the link, as on the rows this replaces.
6. **Each entry carries its time**, at the end of the origin line from 768 px ("14:02 UTC") and after the date below it ("8 July · 14:02 UTC"). On a DRep's Timeline only votes do; here the seven entries are often of one day, and the time is what orders them. UTC or local time follows the reader's preference, as on the Timeline ([spec 07, section 4](07-activity-and-governance.md#4-timeline)).

**What the home page leaves out, and why:**

7. **No count beside an epoch.** The list is the latest seven of the whole site, not an epoch's record, so "5 events" would be a count of what is shown and not of the epoch.
8. **No Show chips, no source line, no Reading this timeline and no Activity in numbers.** Seven entries do not need a filter; the Governance Outlook above already names the source and the time of the last update; the two side cards describe one DRep's record.
9. **No Load older activity.** The list ends with See all activity, which goes to Pulse. From 768 px the link stands at the left edge of the section, under the date column.
10. **No "Came from" line and no bundle.** The site-wide activity API ([`docs/specs/site-wide-activity.md`](../site-wide-activity.md)) returns incoming delegations of ₳ 500 or more one by one and does not say where a delegator came from, so the third line is left out as [spec 07, section 16.2, item 5](07-activity-and-governance.md#162-delegation-entries) provides. Delegator left, stake changes, profile entries and bundles do not occur on the home page.

**States.** Loading: "Loading recent activity…", one placeholder epoch heading and three placeholder cards. Could not load: item 4. Stale: the same list with the dates of the last update and no "Current epoch"; the Governance Outlook carries the stale badge and sentence for the page. Nothing yet: "No recent activity" and "Votes, notes and delegations will appear here when available.", as built today; it is in the standalone prototype and not on a board.

**Rules for the build.**

11. One set of entry components serves the DRep Timeline, the home page and, later, Pulse. The DRep line and the time on every entry are options of those components, off on a DRep's own Timeline.
12. View on GovTool, Rationale and tally, Read note and Voter page repeat down the list, so each link's accessible name includes what it is about (the action's title, the note's title, the stake address).
13. When the two links of a vote entry do not fit on one line they stack, and the areas that take a pointer, at least 44 px high each, do not overlap.
14. The section stays a labelled region with the heading "Recent activity"; heading levels run `h2`, `h3` (epoch), `h4` (entry title).

**What the API does not return yet.** `GET misc/activity` returns, for a vote, the action's ID, title and type; for a note, its title. The compact card also shows the action's status and, when a rationale is published, its first lines, which the Timeline reads from the rationale's address and hash that the timeline API returns ([`docs/implementation/321-timeline-api.md`](../../implementation/321-timeline-api.md), R4: never the rationale's body); the note entry shows the note's first lines. Until the site-wide API returns the status, the rationale's address and hash and the note's first lines, the entry leaves those parts out, as the Timeline does when a reference is incomplete ([spec 07, section 7.4](07-activity-and-governance.md#74-when-the-reference-is-incomplete)). Extending the API has its own build ticket.

**Decided by Darlington, 29 November 2026**, on the four points that were drawn as Q recommended ("1. 7 is good. Lets make sure the tickets implement cursor page endless scrolling upward and downward. Also the epoch dividers should also be sticky and push the other epochs out 2. ok 3. this is fine if it passes seo and accessilibty 4. date and time is good"):

| # | Point | Decision |
| --- | --- | --- |
| 1 | How many entries | Seven. The home page does not page. Endless scrolling in both directions is for Pulse (section 6.3) and a DRep's Timeline (spec 07, section 19, item 6) only, confirmed by Darlington the same day: "endless scrolling is pulse and drep profile timeline only". The Pulse feed waits for its design ([#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273)) in full |
| 2 | Show chips on the home page | None; they belong to Pulse |
| 3 | The DRep's name is a link by colour and weight, with no underline | Stands, on the condition that it passes accessibility and search; item 16 |
| 4 | The time on every entry | Shown, with the date |

15. **The epoch heading stays in view and is pushed out by the next one**, on the home page as on the Timeline and Pulse ([spec 07, section 19, item 5](07-activity-and-governance.md#19-amendment-29-november-2026-the-timelines-entries-on-the-home-page-and-on-pulse)).
16. **The DRep link without an underline: what it has to meet, and Q's reading that it does.** The name stands on a line of its own and is not a link inside a sentence, so the rule that a link in running text must differ from the text by more than colour (WCAG 1.4.1, failure F73) does not apply to it; it also differs by weight. The link shows an underline on hover and on keyboard focus, and the focus ring of the system. Its text meets 4.5:1 in both themes (measured in the prototype, section 11.4). Its pointer area is at least 44 px high. Its accessible name is "View name (DRep ID)". For search it is an `<a href>` to the profile whose text is the DRep's name, or "No name provided" and the DRep ID; an underline has no bearing on that. What search does need is the links in the HTML the server sends: the first seven entries are rendered on the server and not only fetched in the browser. Not tested with a screen reader or against a search engine's renderer; this is a reading of the rules, not a test result.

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
| Ongoing workstreams | Seven groups, each a list of items with a status badge and one line of detail: Constitution, Constitutional committee, Hard forks, Leios and the guardrails, Treasury and budget, Research funded by the treasury, Governance proposals in the CIP process. The Constitution group links to the Learn › Constitution page at `/learn/cardano-governance-constitution` (section 6.3) |
| History of the conversation | The discussion is closed. One paragraph says where it took place (pull request 380, opened 17 November 2022, merged 30 June 2023, last comment 1 July 2024) and that all 753 comments are kept on the site; then the comments in order, a button for the next 20, and a link to the original pull request (external) |
| Loading | Title stays; contents and body are placeholders; "Loading CIP-1694…" |
| Error | "We could not load CIP-1694", the reason, Try again and Read on GitHub |

Where the workstream content comes from: governance actions from the Koios `proposal_list` endpoint and pull requests from `cardano-foundation/CIPs`, both read on 17 November 2026; the constitution's versions from `IntersectMBO/cardano-constitution`. One item is marked "Not found": we could not find a published amendment to the constitution's guardrails for the Leios parameters. **The list has no owner at Lido Nation (decided by Darlington, 21 November 2026):** "Ongoing workstream can belong be awarded or carried by any group within cardano... None of them are currently attached to lido". Each item is intended to name the group that carries it. #406 adds an explicitly illustrative carrier placeholder on the CIP-1694 Ongoing workstreams section, not Home; it is not factual attribution. Actual carrier attribution and how the list is kept current remain implementation/content work.

Ongoing workstreams and History of the conversation are in English on every language board; they are not translated yet.

Not drawn, to settle when the reader is built against the real document: images and figures, nested lists, inline code, and a code line too long for 375 px (it should scroll sideways inside its block).

### 6.3 Pages to build later

| Page | Route | Reached from |
| --- | --- | --- |
| Analytics | `/analytics` | Header, mobile menu, footer, View analytics on the home page |
| Pulse | `/cardano-governance-pulse` | Explore menu, mobile menu, footer, See all activity on the home page |
| Learn › Constitution | `/learn/cardano-governance-constitution` | Explore menu, mobile menu, Read the constitution on the CIP-1694 page |

The Constitution route was **decided by Darlington on 21 November 2026**: "Yes, /learn/cardano-governance-constitution." He was asked about `/learn/constitution`, the route the build tickets had assumed; the path he gave is the route. No other route changes with it: the CIP reader stays at `/learn/cip-1694` and About DReps at `/dreps`. The footer has no Constitution link. The placeholder route is built by [#260](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/260) and the page is designed in [#274](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/274). **The Constitution is designed (5 December 2026):** the page, its version history and the comparison of two versions are in [spec 13](13-constitution.md) and in the Penpot file `1694.io — 31 Constitution (optimized)`; the prototype's `Constitution (to build)` board is replaced in place by the page and a `Constitution: compare` board is added.

One rule is decided for Pulse ahead of its design (21 November 2026; section 5.3, row 1): delegations under ₳ 500, which the home page leaves out, are shown on Pulse grouped.

**Pulse uses the timeline presentation (decided by Darlington, 29 November 2026):** "lets replace the 'Recent activity' on the home page and eventually the pulse page to reuse the timeline presentation from the drep profile page". Pulse is to be drawn with the epoch groups, the rail and the entries of a DRep's Timeline, each entry naming its DRep, as the home page now is (section 5.4). Decided the same day for the full list: it pages by cursor and scrolls without end both upward and downward ("Lets make sure the tickets implement cursor page endless scrolling upward and downward"), which confirms the decision of 21 November 2026 in [#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273); and the epoch headings stay in view and push each other out (spec 07, section 19, item 5). What else follows is Q's reading and is for [#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273) to settle, not decided: the grouped small delegations take the Timeline's bundle form ("14 delegation changes", opened in place); Pulse, unlike the home page, has the Show chips; the list's two endless ends replace Load older and Load newer activity. The placeholder board `Pulse (to build)` on page `12 Prototype` says so since revision 2387. Pulse itself is not drawn.

They are not designed yet. In the prototype each is a placeholder board marked "Page to build later". Each has a design ticket: Analytics [#272](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/272), Pulse [#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273), Constitution [#274](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/274). The decisions below were taken ahead of those designs on 21 November 2026; the ones marked Q are Q's under Darlington's delegation, not his words (section 11.0a).

**Analytics is designed (2 December 2026):** the frame, the Treasury tab and the DReps tab are in [spec 11](11-analytics.md) and on Penpot page `27 Analytics`; the prototype's Analytics board is the Treasury tab. The three other tabs are not drawn yet.

**Analytics is a tabbed page (decided by Darlington, 21 November 2026):** "tabs for each set in this order: treasury, drep, governance actions". The tabs, in order:

| Tab | Route | Decided by |
| --- | --- | --- |
| Treasury | `/analytics` | Darlington (the tab and its place); Q (the route) |
| DReps | `/analytics/dreps` | Darlington (the tab and its place); Q (the route) |
| Governance actions | `/analytics/governance-actions` | Darlington (the tab and its place); Q (the route) |
| Voting bodies | `/analytics/voting-bodies` | Q |
| Delegation | `/analytics/delegation` | Q |

Voting bodies and Delegation as the fourth and fifth tabs, and the five routes: decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"). With them: per-DRep rankings stay in the directory ([spec 05](05-drep-discovery.md)), and budget proposals are not a tab, because they have their own pages ([spec 09](09-budget-proposals.md)). Each tab is its own address and the URL alone decides the tab. View analytics on the home page lands on Treasury.

**Pulse is live (decided by Darlington, 21 November 2026):** "Automatic and live/realtime as events come in newest on top, endless scrolling on both ends with browser supported urls". The newest event is on top, the list scrolls without end towards older and newer events, and a position in it has an address. Two points are Q's: new events arrive automatically only while the reader is at the top of the list, so nothing moves under a reader who has scrolled down; and the position is addressed as `?at=<anchor>` on the route above, `/cardano-governance-pulse?at=<anchor>` (decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own")).

**The Constitution page compares versions (decided by Darlington, 21 November 2026):** asked whether comparing versions is out of scope for the first version, "Lets include it". The comparison is part of the Constitution page, under `/learn/cardano-governance-constitution`, and `/learn/cip-1694` keeps its address (decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own")).

### 6.4 At 1536 px

Boards [`About DReps — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=ca3cd1cc-cca9-5ba7-8c55-c8c508615f69&board-id=3a62e164-f692-5303-b95a-3f9cce467861), [`About DReps — 1536 — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=ca3cd1cc-cca9-5ba7-8c55-c8c508615f69&board-id=6b67bf3f-144c-5763-93b2-ae3c778661a8) and [`CIP-1694 — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=ca3cd1cc-cca9-5ba7-8c55-c8c508615f69&board-id=34cf273e-aeff-5efc-90d3-b3155a88ba41).

**What the width is for: margins round the reading column, and on the CIP page a place for where the text comes from.** Both pages are long text, so nothing is widened.

| Part | Rule at 1536 px |
| --- | --- |
| Contents rail | Stays at the 48 px margin, 256 px wide, as at 1280 px |
| Reading column | Keeps its 720 px and is centred in the page (it starts at 408 px), instead of starting right after the rail. Headings, text, tables, the numbered steps, alerts and buttons all stay inside it |
| About DReps, right of the text | Empty. The page's actions (Browse all DReps, Register on GovTool) stay in their sections |
| CIP-1694, right of the text | A card, 296 px wide, level with the title: the source badge, the status badge, the status and dates line, Read on GitHub, and "Opens github.com in a new tab". At 1280 px these sit under the subtitle; at 1536 px they leave the column, so the document starts sooner. The card comes after the title and subtitle in source order |
| CIP-1694 states | Loading: the rail and the column show their placeholders as at 1280 px and there is no card until the document has loaded. Could not load: the alert, Try again and Read on GitHub stay in the reading column and there is no card. Not drawn at this width |
| About DReps states | Connected and owner change the fourth section only. Not drawn at this width |

## 7. System pages

Penpot page `10 System pages`.

| Page | What is drawn |
| --- | --- |
| Not found | "Page not found", the address that was asked for, Browse all DReps and Go to home |
| Unknown DRep ID | "No DRep with this ID", the full ID, the network it was looked up on, and a search field already holding the ID |
| Section loading | The shell stays; breadcrumb, title and content are placeholders; a text says what is loading |
| Could not load | "We could not load this page", that the wallet and settings are not affected, Try again and Go to home |

### 7.1 At 1536 px

Boards [`Not found — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e5f38e01-6f6f-5d70-a9f5-6ad493f23ade&board-id=021eb875-999c-5bed-9147-4d553aba477f), [`Not found — 1536 — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e5f38e01-6f6f-5d70-a9f5-6ad493f23ade&board-id=70be33db-1809-5896-b05e-d9f80c000402), [`Unknown DRep ID — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e5f38e01-6f6f-5d70-a9f5-6ad493f23ade&board-id=787147dc-5319-51b2-a521-fb6ff29b84b2), [`Section loading — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e5f38e01-6f6f-5d70-a9f5-6ad493f23ade&board-id=cdaaae2f-0b70-59b4-ad8b-650c4c1a5aa7) and [`Could not load — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e5f38e01-6f6f-5d70-a9f5-6ad493f23ade&board-id=d8aee45e-5712-5ebe-bfd5-da5e165f48ad).

**What the width is for: nothing; the message keeps its measure.** A system page is one short message and one or two actions. The block stays at the 48 px margin with the measure it has at 1280 px (640 px); it is not centred and not enlarged, so it sits where the page's own heading would. Section loading keeps three placeholder cards across the 1440 px content, since it stands in for a page whose layout is not known yet.

## 8. Shared library

Penpot page `11 Library`. The file is published as a shared library, so the screen tickets can use it from their own files.

| Asset | What exists |
| --- | --- |
| Colour styles | 46: every colour role, once under `Light` and once under `Dark` |
| Text styles | 56 since revision 1693 (51 until then): the type scale for desktop and mobile, the same scale in the Japanese and Chinese faces, and the five styles added by [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) (`title-xl-mono` for desktop and mobile, `prose-h4`, `prose-h5`, `prose-h6`). The title styles carry the size-based names of section 2.2 |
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
- Since revision 2387 the boards `Home` and `Home (signed in)` carry Recent activity in the timeline presentation (section 5.4). On them each DRep's name goes to the DRep profile board (the one long name on the sample is not wired), See all activity to `Pulse (to build)`, and View on GovTool opens GovTool. Rationale and tally, Read note and Voter page are not wired on these two boards.
- 245 click targets: 170 go to another board, 64 open an external site, 11 open the Learn menu. Header, footer, breadcrumbs, buttons and links are wired on every board.
- Checked by clicking in Penpot's viewer: ten targets on the home board and the Learn menu all landed on the right board.
- Not in the prototype: the 375 px screens and the mobile menu, the dark theme, in-page contents links, the notification and wallet dropdowns, search results.
- The boards are plain copies, not component copies, and are rebuilt with the other pages.

## Motion and continuity

**GovTool cloud, proposed signature.** Echo the legacy `Background.tsx` at `3e4c04d3`: soft blue upper left and warm orange lower right. Use two local radial gradients with theme accents on one clipped, non-interactive layer behind the page heading. Keep header, text, controls and scroll position still. `motion-cloud`: on first arrival drift down 36 px from 45% opacity to transparent over 1200 ms ease-in-out. On committed navigation to a different public section use 34%, 20 px and 650 ms. Keep the colour visible through the first third. Use `--cloud-cool` and `--cloud-warm` mapped to `--data-1` and `--data-2` in the active theme, including System. Never gate content or imply loading progress. Cancel the previous effect rather than queueing. Skip on restored history, query, hash, pagination, tab or theme changes, polling, error, signing and payment surfaces. With reduced motion or unsupported animation render the clean background immediately. Check contrast at peak in both themes and verify no added image requests or layout shift.

For new and changed UI tickets, name the change a reader needs to notice. Choose one treatment below or say **static**. These are design defaults, not a claim that the tokens have shipped. More specific feature rules take precedence, including §5.2, [activity charts](07-activity-and-governance.md) and [Pulse arrivals](12-governance-pulse.md).

| Role | Trigger and treatment | End state |
| --- | --- | --- |
| `motion-feedback` | Hover or press: 120 ms ease-out on the control surface colour only. | Focus, disabled and selected semantics update immediately. No moving targets. |
| `motion-panel` | Desktop popup: fade the surface in over 180 ms ease-out from its trigger edge, up to 4 px travel. Mobile menu: fade the backdrop only, same timing. | Links and focus ring visible immediately. Close immediately or fade inert decoration for 120 ms ease-in. Escape restores the opener on dismissal. |
| `motion-reveal` | Accepted user query or chart/table switch: one 180 ms ease-out opacity change on the incoming region, never per row. Skip if it contains focus. | Keep controls and scroll anchor stable. Reserve space while pending. Ignore superseded results. Show errors and empty states without delay. |
| `motion-mark` | One meaningful event: reveal the decorative part of a status icon once over 240 ms ease-out. | Persistent icon and localized text, never colour or animation alone. No replay on polling, hydration or Back. |

**Graphics.** On a confirmed receipt, reveal the check inside a fixed outline only when the authoritative result first becomes confirmed. Signing, submission and pending are distinct text states, not progress toward guaranteed success. Cancellation and failure stop the effect and expose recovery immediately. A ballot selection check means selection only. In Learn, a reader choosing a stage can reveal its connector once using `motion-mark`; retain all stage labels and alternate outcomes. Do not animate ledger values, imply a predicted outcome or stage a page-wide entrance.

**Implementation.** Use shared Tailwind tokens, CSS and UI SDK states per the [stack decisions](../07-release2-stack-decisions.md). Default to the complete static state. Enable movement and decorative fades only under `prefers-reduced-motion: no-preference`. Prefer opacity and transform; no `transition-all`, layout tween, flashing, new loops or motion dependency. Interrupt on the next action. Never wait for animation events to navigate, restore focus, submit, announce or release input. Hide decorative layers from assistive technology and pointer events. Announce a meaningful asynchronous result once, not each frame.

**Ticket acceptance.** Under Details record trigger, previous and next states, role or static rationale, affected component, interruption, reduced alternative and source of truth. Under Recommend tests cover keyboard, touch, rapid reversal, slow/error responses and Back. Compare 320, 375, 768 and 1280 px in both themes with normal and reduced motion and a long translation. Attach a normal-speed capture and static end state; verify no extra layout shift, lost focus, hidden content, duplicate announcement or repeated action. Link the relevant board and implementation under Potential code references. Mark untested cases explicitly.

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

Boards on pages 08 to 10 are named `Screen — width — theme — state or language`, for example `Home — 375 — light — stale`. There are 29 home boards, 45 Learn boards and 32 system boards: the 27, 42 and 27 of revision 234 and, since revision 880, two, three and five at 1536 px (sections 5.1, 6.4 and 7.1).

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
| Approval | **Not yet.** Components, shell, home, Learn, system pages and library are reviewed by the assistant and an independent reviewer, not yet by Darlington. **Action: Darlington:** review them |
| Translations | Draft, by the assistant. A second model checked every string in the five languages and its corrections were applied (34 strings). On 1 December 2026 ([#270](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/270)) the 41 home panel strings got model drafts and one English string now has one translation across these screens. Not checked by native speakers; members of the community review them in Weblate (section 11.5). Swahili governance terms and "pochi" for wallet need that review most |
| Control size on phones | Accepted by Darlington on 16 November 2026: controls are 40 px tall at 375 px, above the 24 px WCAG 2.2 AA minimum and below the 44 px platform guideline |
| Favicon at 16 px | Settled. The stacked numerals were not legible at that size, so the 16 px favicon is "16" on the ledger rule; see `02-brand-and-logo.md` |
| Header | Redrawn on 16 November 2026 to Darlington's direction: icon-only buttons on the right, navigation centred. Not yet tested with users: a first-time visitor has to recognise the wallet icon to connect. The network label was moved out of the header into the wallet dropdown at his request, so on the preview site nothing in the header says it is a test network |
| Icon set | Lucide (ISC licence), chosen by Darlington on 16 November 2026. Header icons, menu, close, chevron and check use it at 20 px and 16 px |

Open, for the tickets that follow. Nothing in this table waits on a decision by Darlington:

| Item | Why it is open |
| --- | --- |
| Line length of the reading column | **Decided, not open (Darlington, 20 November 2026: "Reading width Yes as drawn").** The reading column stays 720 px, which sets body text at about 95 to 108 characters a line at 1280 and 1536 px; the usual target is 65 to 75. Not changed by the 1536 px tier (section 2.4, rule 2) |
| `assets/tokens.json` does not carry the 1536 px tier yet | It has to change together with the generated `tokens.css` (section 2.4), in a build ticket |
| The header menu under Learn | New on these boards. With no Learn index page it needs a menu or a page. Drawn as a menu with a chevron |
| Navigation below 1024 px | With Analytics and Pulse added, five items no longer fit beside the icons at 768 px, so the navigation moves into the menu button below 1024 px |
| Analytics, Pulse and Learn › Constitution | Linked from the header, home and CIP page and not designed yet. Design tickets: [#272](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/272), [#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273), [#274](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/274). What is already decided for each is in section 6.3 |
| Ongoing workstreams content | Compiled by the assistant from public sources on 17 November 2026; needs a check by someone who follows governance. It has no owner at Lido Nation: each item names the group that carries it, and upkeep is left to implementation (decided 21 November 2026; section 6.2) |
| Comments shown on the CIP page | Three real comments from the pull request are quoted on the boards as samples |
| Navigation is centred between the logo and the icons, so it sits about 54 px left of the page centre | His instruction; the reviewer noticed it on sparse pages |
| "Active DReps" is not explained on the home page | It is defined on the directory, ticket #239 |
| Home shows no keyboard shortcut or other accelerator | Not asked for; the reviewer scored efficiency 2 of 4 |
| CIP reader: images, nested lists, inline code, very long code lines | The built reader and long-code stress case are now checked in section 11.3. This does not retroactively turn the boards into an interactive test |
| 320 px and 200% zoom | Not drawn in the original design pass. The built pages are now checked at 320 px and at genuine 200% browser zoom, section 11.3 |
| Editing a library component to see every copy follow | Not exercised in the editor; checked by structure only |
| Real interaction | Not exercised by the design pass. Built-browser hover, keyboard order and menus are checked in section 11.3; real screen readers and wallet verification are not replaced by those checks |

These checks cover pages 00 to 11 of the Penpot file. The screens in #238–#245 are not designed yet.

### 11.0 Decisions by Darlington, 21 November 2026

Each was a point this document or its build tickets had left open. Rows 1 to 3 are drawn since Penpot revision 1693, under [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) (section 11.2). Row 4 is an address and was not part of that pass.

| # | Asked | His answer | Written in |
| --- | --- | --- | --- |
| 1 | Whether the info bubble's icon alone may be 18 px, when the Icon component allows 16, 20 or 24 | "Lets try 20" | Section 3.1, item 1: 20 px; the Icon component keeps its three sizes; confirmed as drawn on 22 November 2026 ("looks good") |
| 2 | Whether the signed-out wallet dropdown holds one "Connect wallet" button and the network label | "One connect button, signout should in the in the connected wallet / user preference dropdown, Should say signout/switch wallet." | Section 4.3; [spec 04](04-wallet-and-ownership.md), section 10: the row reads "Sign out / switch wallet" |
| 3 | Whether the GovTool button on the home page is secondary with an external-link arrow, Search staying the only primary button | "Yes, search stays the only primary" | Section 5, the Opening and On GovTool rows |
| 4 | The Constitution route, asked as `/learn/constitution` | "Yes, /learn/cardano-governance-constitution." | Section 6.3: `/learn/cardano-governance-constitution` |

### 11.0a Decisions of 21 November 2026 on Analytics, Pulse, the workstreams and the Constitution, and Q's decisions

Decided by Darlington, 21 November 2026, in his words:

| # | Asked | His answer | Written in |
| --- | --- | --- | --- |
| 5 | What the Analytics page shows | "tabs for each set in this order: treasury, drep, governance actions" | Section 6.3: a tabbed page, those three tabs first |
| 6 | Whether Pulse updates on request or automatically | "Automatic and live/realtime as events come in newest on top, endless scrolling on both ends with browser supported urls" | Section 6.3 |
| 7 | Who owns the Ongoing workstreams list | "Ongoing workstream can belong be awarded or carried by any group within cardano... None of them are currently attached to lido" | Section 6.2: no Lido Nation owner; each item names the group that carries it; upkeep left to implementation |
| 8 | Whether comparing versions of the constitution is out of scope | "Lets include it" | Section 6.3 |

Decisions by Q under Darlington's delegation, 21 November 2026. He wrote: "Please make all decisions going forward and close all loops on your own". These rows are Q's decisions under that delegation, not his words.

| # | Point | Decided | Written in |
| --- | --- | --- | --- |
| 1 | The sign-out row for a session signed in with a login file | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): "Sign out", since there is no wallet to switch; a session signed in with a wallet keeps "Sign out / switch wallet" (his words) | Section 4.3; [spec 04](04-wallet-and-ownership.md), section 10 |
| 2 | Analytics: the fourth and fifth tabs, and the routes | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): Voting bodies, then Delegation; routes `/analytics`, `/analytics/dreps`, `/analytics/governance-actions`, `/analytics/voting-bodies`, `/analytics/delegation`; per-DRep rankings stay in the directory; budget proposals are not a tab | Section 6.3 |
| 3 | Pulse: when new events arrive, and the address of a position | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): new events arrive automatically only while the reader is at the top; a position is `?at=<anchor>` on `/cardano-governance-pulse` | Section 6.3 |
| 4 | Where the constitution's version comparison lives, and the CIP reader's address | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): under `/learn/cardano-governance-constitution`; `/learn/cip-1694` keeps its address | Section 6.3 |
| 5 | Footer wording | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): the line under the logo is the home page title, as drawn; the "Project" links stay as drawn, and one with no destination at build is left out | Section 4, open points |

### 11.1 The 1536 px tier, checked at revision 880

Checked on 19 November 2026 on the file as written and read back at revision **880**. Before writing, the live file read 865 and matched the verified read-back of 865 on every board (the guarded writer compares each live board with it and stops on a difference; none). The writer added 44 boards, changed 7 (the Read me, the Foundations grid board, both Shell boards, and three Notes tab boards at 1536 px that gained links) in content, moved none, cleared no page, and read the file back: it matches the build on every board, with no broken component, shape, main-instance or link reference (12,314 component copies, 2,374 links with a destination in the whole file). Whole file: containment, target size, overlap and contrast **394,227 checks, none failed** (contrast 80,937); text fit from the font files **74,618 texts, none failed**; offline structural audit 0 errors, 0 warnings over 154,858 objects; library 181 components in 42 variant sets, no broken reference (six added: the wide Header variants these boards use; none changed or removed). Penpot's own validation in the editor: `debug.validate()` returned no errors at revision 880. Opening the editor for it moved the counter to 881; a fresh read of 881 equals the read-back of 880 on all 154,858 objects once text layout data is removed, with the same pages, components, colours, text styles and flows. Rendered by Penpot's own renderer: **all 53 boards added or changed** (the 49 boards at 1536 px in the file, both Shell boards, the Foundations grid board, the Read me), 4,371 text blocks, none taller or wider than its box. The assistant looked at 12 of them closely and 21 at reduced size; the other 20 were seen only as local previews in a fallback font while drawing, or not by eye (the dark Shell board, the Read me). Prototype: 147 links on the 1536 px boards, every one to a board on its own page; 10 of them clicked in Penpot's viewer, 10 landed where the file says (three on page 15, two on page 16, five on page 17; two failed on a first run with a browser error before the click and landed when run again). The other 137 were checked by structure only. The 1536 px boards of pages 08, 09, 10, 13 and 14 carry no links: nothing they lead to is drawn at this width.

Not checked: no independent design review of any 1536 px board, and Darlington has not seen them; only the default state is drawn, in English (the state rules above are written, not drawn); no board between 1280 and 1536 px or above 1536 px; keyboard order across the new columns is a written requirement.

Evidence is kept in the conversation's Files: generators and working notes `93df7ccfe0144dacad3f5daf8f423cb2`, the build written as 880 `f8f454ae6db946029b5da8aafd933c9f`, the read-back of 880 `d1d1c03d027b44fcafdce963893a9dd5`, the read of 881 `ac8e789082ee4e6bb1cd052a0b6ad2cd`, audit reports and the 53 renders `93bd830b65d841e39b10c2a7d7ae5c6c`.

### 11.2 The design pass of 21 November 2026, written at revision 1693

Ticket [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) is one pass that drew what was decided between 19 and 21 November 2026 after the boards it changes had been drawn and verified. This section records what it did to the type styles and to the shell. What it drew for one screen is in that screen's document: [spec 04](04-wallet-and-ownership.md), section 15.11; [spec 06](06-profiles-and-metadata.md), section 16.6; [spec 07](07-activity-and-governance.md), section 16.5; [spec 08](08-notes-and-publishing.md), section 16, "The design pass of 21 November 2026"; [spec 09](09-budget-proposals.md), sections 19.2d and 19.4a, which also hold the record of the whole write and the checks on the whole file.

**Source.** File `1694.io 2.0`, id `567e025f-9099-812e-8008-f346ae1e37b3`, **revision 1693**, written on 21 November 2026 with the guarded writer and read back. The live file read 1469 before the pass; 1470 to 1472 were a trial write and 1473 to 1693 the write of the whole file. The file held 1,696 boards then (1,527 before): 169 added and 1,477 replaced.

**Three writes, one pass.** Revision **1693** is the first write, of the whole file: everything this section records was drawn then. Revision **1722** is the second write (1695 to 1722): it added page `19 Budget proposals: languages` with 250 translated budget boards, and replaced `00 Read me` and the type scale sheet of page `05 Foundations`. Revision **1736** is the third write (1724 to 1736): it corrected one Japanese board of page 19. Between the writes Penpot's validator session moved the counter by one each time, to 1694 and to 1723, with no board changed. The live file reads **1736**: 20 pages, 1,946 boards. Neither later write changed a component, a text style or the id of a board ([spec 09](09-budget-proposals.md), sections 19.1, 19.2d and 19.4a).

**Type styles** (section 2.2):

1. **27 title styles renamed in place, ids kept:** `display` to `title-2xl`, `heading-1` to `title-xl`, `heading-2` to `title-lg`, `heading-3` to `title-md`, `heading-4` to `title-sm`, in the groups `Desktop`, `Mobile`, `Japanese / Desktop`, `Japanese / Mobile`, `Chinese / Desktop` and `Chinese / Mobile`.
2. **Five styles added:** `Desktop / title-xl-mono` (36 / 44) and `Mobile / title-xl-mono` (28 / 36), both weight 400; `Desktop / prose-h4` (18 / 26), `Desktop / prose-h5` (16 / 24) and `Desktop / prose-h6` (14 / 20). The library holds **56** text styles. None is named `display` or `heading-1` to `heading-4`.
3. **Each text is linked by name, within the scale of its board:** `Mobile` under 768 px, `Desktop` from 768 px. This mends the fault the heading audit of 20 November 2026 found, where the generator looked a style up by face, size and weight and kept the first match. `Desktop / title-lg` now has 205 texts (it had none, and the 205 desktop section titles were linked to the mobile page-title style). No desktop text is linked to a `Mobile` style, and no board has more than one text linked to its page-title style (42 had).
4. **The voter page's `h1`,** the shortened stake address: 76 texts on pages 12, 15 and 16 are linked to `title-xl-mono`. Their weight went from 600 to 400, which is a visible change on those boards.
5. **Heading layers are named with their level,** `h1 / …` to `h4 / …`: 7,062 layers on pages 08 to 10 and 12 to 18.
6. **Historical naming gap at revision 1693:** 233 texts in a title style that are not headings, in 43 kinds (step numerals, avatar initials, mobile menu rows, reference sheets, the "(to design)" placeholders, the title in the editor's preview); headings drawn in a style that is not a title style; headings present for assistive technology only, which are not drawn; the loading boards; and pages 06, 07 and 11. 475 boards have no `h1` layer: the dialogs of page 13, and the loading and placeholder boards.
7. **Four sheet captions are linked to no style now:** "Components — light", "Components — dark", "Shell — light" and "Shell — dark", in the serif face at 24 px on wide boards. That size exists only in the mobile scale, which a wide board does not use.
8. **Note titles at 375 px** are 28 / 36 (`Mobile / title-xl`) on every 375 px board of Note, Write a note and Edit note ([spec 08](08-notes-and-publishing.md), section 12).

**Shell** (sections 3.1, 4, 4.0, 4.2, 4.3 and 5): the Proposals menu in every Header variant and the 2.0 links, Notes among them, in every Footer variant; one mobile menu with the Home row; the signed-out wallet dropdown and "Sign out / switch wallet"; the info bubble's icon at 20 px on 66 buttons; the GovTool button as the secondary variant with ↗ on all 29 Home boards and on the Home boards of page 12. Two components were added, none removed and none changed: `Menu`, `items=2, selected=none`, in the light and in the dark set; the library holds 214 components.

| Page | Board | Id |
| --- | --- | --- |
| `07 Shell` (`b3089c9e-fe89-4d61-938d-2f3ff13e6c7e`) | [`Shell — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b3089c9e-fe89-4d61-938d-2f3ff13e6c7e&board-id=eb2b67a5-80bf-428e-aa03-564fc374cfb8) | `eb2b67a5-80bf-428e-aa03-564fc374cfb8` |
| `07 Shell` | [`Shell — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=b3089c9e-fe89-4d61-938d-2f3ff13e6c7e&board-id=c82dfce7-16bc-4401-9ff3-aaf80aabf194) | `c82dfce7-16bc-4401-9ff3-aaf80aabf194` |
| `08 Home` (`b74846ca-74d3-5ca1-809b-77dd6cf50c45`) | `Home — 1280 — light`, the first of the 29 Home boards | `ca8a8388-65d7-5b43-8123-28a9b7fb36d1` |
| `12 Prototype` (`6777a122-d2ec-582c-86e2-35ba65969e18`) | `Home` | `c5dfa9f2-54bd-52f5-858f-1ff70a1d5c66` |
| `12 Prototype` | `Home (signed in)` | `102793d1-1e54-56e3-afd5-ec1f58b573bf` |
| `13 Wallet and account` (`7c27a93d-babd-5bb7-9874-eae83a13726c`) | `Account menu — 1280 — light`, the first of the 16 `Account menu` boards | `a65ed77d-1058-53a9-b06d-4793ea3a523d` |
| `18 Budget proposals` (`63991c06-1433-5ee7-8328-a4302f4af798`) | `Proposals: navigation menu open — 1280 — light`, the first of six (1280, 375 and 768 px, light and dark) | `091f8fb5-447e-507d-b57c-aa9756a8ede7` |
| `18 Budget proposals` | `Navigation: today and with the Proposals menu — 1280 — light`, the first of four | `289189f4-95ad-594d-b5b4-542396d44d6c` |

The ids were read from the read-back of revision 1693, where every board's id is. Each is the same in the read-back of revision 1736.

**Judgements of the pass.** Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); these are Q's decisions, not his words:

1. The Header and Footer variants were redrawn in place and the copies were not swapped (section 4.2, item 4 of "As drawn").
2. On the connected and owner Home boards the DRep band's second button became the secondary variant, so that Search is the only primary button on the page (section 5).
3. The Japanese sign-out label was shortened to "サインアウト / ウォレット切替" (section 4.3).
4. The signed-out wallet dropdown opens with the line "No wallet connected" above the network label (section 4.3).

**Open, and not done:**

- **Confirmed, Darlington (22 November 2026):** the info bubble's icon at 20 px, as drawn: "looks good" (section 3.1, item 1).
- **#406 library consolidation, revision 1933:** 13 field-by-field equivalent Header/Footer duplicate pairs consolidated; six distinct variants retained, with Home-selected versus no-selection names corrected. See [the #406 completion record](406-design-cleanup-completion.md). The info bubble is still not a library component (section 3.1).
- **#406 heading annotations, revision 1933:** 1,928 layer-name/screen-reader metadata changes address the scoped heading gap (see [the #406 completion record](406-design-cleanup-completion.md)). Hidden `sr-only` labels are implementation annotations, not a screen-reader or accessibility test.
- **Page `05 Foundations`: done in the second write.** At revision 1693 the page was not written and its type scale sheet still printed the old names, `display` and `heading.1` to `heading.4`. The board `Foundations — type scale` (`68886f90-d1a7-4844-8546-e76203ea78a0`) was replaced at revision 1722 and prints `title.2xl`, `title.xl`, `title.lg`, `title.md` and `title.sm` (read from the read-back of revision 1736). Nothing is owed here.
- **Not looked at by eye:** of the boards of this section, Penpot's render of `Shell — light` (the headers, the Proposals menu, the signed-out wallet dropdown and the mobile menus with the Home row) and of the voter page at 1280 px light (the address in `title-xl-mono` at weight 400) were looked at. `Shell — dark`, the Home boards, the `Account menu` boards and the footers were rendered and measured, not inspected ([spec 09](09-budget-proposals.md), section 19.4a).
- **"Responses (8)" on the single note page is `title-md`, as section 2.2.1 gives it** (decided by Darlington, 22 November 2026: "Lets go with the spec"). The boards drew it in `title-sm` (18 / 26); they were redrawn at revision 1765, so a writer's `h4` (`prose-h4`, 18 / 26) is now one size below the page's own heading ([spec 08](08-notes-and-publishing.md), section 16).
- The five translations of every new or changed label are unreviewed drafts. The helper that draws the mobile menu writes its rows in English unless a board relabels them; the translated menu boards of page 19 relabel them ([spec 09](09-budget-proposals.md), section 19.5).
- No independent design review, and Darlington has not seen the boards of this pass.
- Still not drawn: 320 px, 200% zoom and right to left, as section 11 says.

**Checks.** On the build as it was written, before the write: geometry and contrast **729,602 checks, none failed** (containment 243,386; minimum size 243,386; non-overlap 88,738; contrast 154,092); text fit from the font files **144,337 texts, none failed**. The writer's guard passed, and its comparison of the read-back with the build found no board different and no broken reference: 20,927 component copies and 6,434 links in the whole file. The checks on the read-backs (the same audits, the structure audit, the library report and the links), Penpot's validator, the native renders and the two prototype clicks are recorded once, in [spec 09](09-budget-proposals.md), section 19.4a: none failed on the read-back of 1693 or of 1722, the validator returned no error at either, and 1,475 of 1,475 boards in the render batches rendered (1,473 added or visually changed boards and two unchanged Foundations sheets).


### 11.3 Built-browser verification, 27 November 2026 (#271)

This is application verification, not new design approval. The browser was **Google Chrome for Testing 159.0.8154.6 on Debian 12**, with **Cypress 16.3.0, cypress-axe 1.7.0 and axe-core 4.14.1**, Node 26.13.1 and pnpm 12.21.0. The baseline is `release/2.0.0` at `f6f176e8`, plus the #271 semantic fixes (`173dbacd`) and browser coverage (`14e0529b` and subsequent readiness correction). These are isolated production-build checks, not claims about a Preview deployment. English is the focused accessibility matrix; the existing reading-page, header, footer and locale specs retain their multilingual coverage.

| Check | Result and boundary |
| --- | --- |
| Whole-page automated accessibility | The shell, home, About DReps, CIP-1694, not found, unknown DRep, section loading and section error are checked in both themes. `cypress/e2e/Accessibility/site.cy.ts` fails on every serious or critical axe finding, with rule IDs and targets. This is not a screen-reader result. Full-document axe is allowed 10 seconds, rather than the global 2-second command limit. |
| Narrow widths and wide caps | The same seven page/state cases in both themes assert no sideways page/body overflow at 320, 375, 768, 1024, 1280, 1440, 1535, 1536 and 1920 CSS px. The container width and centring are checked, including the 1200 px cap below 1536 and the 1440 px cap at and above it, less any reserved scrollbar. |
| Text spacing | At 320 and 640 CSS px, apply line height 1.5, paragraph spacing 2em, letter spacing .12em and word spacing .16em. Assert no page overflow, clipped header controls, vertically clipped un-clamped text or overlap between adjacent text blocks. Intentional screen-reader-only text and designed line clamps are not treated as failures. |
| Genuine 200% browser zoom | All seven cases in both themes passed with the spacing overrides also applied. A temporary, local-only Chrome extension called `chrome.tabs.setZoom(tabId, 2)` at a physical viewport of 1280 by 900. The measured CSS viewport was 640 px and device pixel ratio 2. No CSS `zoom` or pinch-zoom `pageScaleFactor` was used. The narrow header remained visible; its menu opened and closed, and the home search submitted with Enter. |
| Keyboard and reading order | Native Tab walks at 320 and 1536 px in both themes reach the footer without a trap, with visible outlines. The lower home controls remain in source order: DRep band, Recent activity, Learn, GovTool. Existing header/dropdown, mobile-menu, About DReps contents and system recovery tests cover activation, Escape and focus return. The CIP contents and full main reading column now precede the source-metadata side panel in DOM order, without changing the CSS grid positions. Home chart bars remain decorative; their values and labels are visible in definition lists. Loading and error live regions are asserted in the DOM. Spoken announcements remain unverified. |
| Hover and focus contrast | Browser-painted colours are sampled for primary and secondary buttons, content links, header navigation/icon triggers and footer links, in both themes. Text must be at least 4.5:1 and the focus outline at least 3:1 against its adjacent painted surface. Native Chrome pointer hover and keyboard-induced `:focus-visible` were measured independently: 24 samples, minimum text contrast **7.98:1**, minimum focus-outline contrast **7.64:1**. The automated Cypress regression forces pseudo-states and the shared component design-preview CSS branch because its application iframe reports no hover capability; it does not misreport a default fill as hover. Preview attributes and forced states are cleared after each sample. Numeric regression results are written to `cypress/screenshots/contrast-{light,dark}.json`. |
| Small defects corrected | Both decorative shell backgrounds now have empty alt text. Read-only CIP task checkboxes retain their checked/disabled state and receive names from their own list-item text, excluding nested tasks. The CIP metadata side panel follows the main reading column in DOM order. Whole-page axe, browser source-order assertions and focused component regressions cover these corrections. |
| End-to-end alignment | The reader and workstreams use the shipped `/learn/cip-1694` route, not `/dev/cip-reader`. Reader loading/error/stale tests remain in `CipReader.test.tsx`; the production browser test retains long-code scrolling using the isolated source fixture. Home and system theme checks use persisted preferences, not a manually changed root attribute. Valid article headers do not count as extra shell banners. |
| Reproducibility | The browser runner seeds a fresh temporary CIP cache from the full checked-in source fixture, with the former long-code stress case appended, and serves the checked-in conversation archive on an isolated loopback fixture API. No GitHub availability, live backend, database, chain or wallet is required. Unexpected browser API calls still fail; only the existing three wallet/note specs are quarantined. Cache, API and Next processes are cleaned up after the run. |
| Full active browser suite | **Pass: 330 tests in 24 specs, retries disabled.** The combined production build and suite took **662.3 seconds locally** (Cypress itself 6m47s); the three existing wallet/note quarantine entries are unchanged. This exceeds the original ten-minute local target in #366, while remaining inside the configured twenty-minute job timeout. CI-runner duration is not claimed; measure it and use the documented split policy rather than reducing coverage. |
| VoiceOver | **Not run. No version used.** This Linux environment does not provide macOS/iOS VoiceOver. A real VoiceOver and Safari pass remains required before claiming screen-reader acceptance. Results go in [the #863 test sheet](../863-screen-reader-pass.md). |
| NVDA | **Not run. No version used.** This Linux environment does not provide Windows NVDA. A real NVDA and Firefox pass remains required before claiming screen-reader acceptance. Results go in [the #863 test sheet](../863-screen-reader-pass.md). |

#### Written keyboard walk-through

1. Reload Home. The first Tab reveals **Skip to content**. Enter focuses `main#content`; the next Tab reaches the search field. Type a query and press Enter: the locale-aware DRep directory opens with that query. Without taking the skip link, Tab proceeds through the logo and header.
2. At desktop width, header order is logo, DReps, Proposals, Analytics, Explore, Search, Language, Notifications, Wallet. Open menu triggers with Space or Enter, use arrow keys in the menu, and Escape to dismiss and return focus to the trigger. Language changes retain the current route, query and fragment; theme choices persist. These actions are covered by the existing header/dropdown browser specs.
3. At 320 px the header order is logo, Search, Notifications, Wallet, mobile-menu trigger, then main content. Open the mobile menu, move through Pulse and the grouped destinations, and use Escape to dismiss. Hidden desktop controls are not keyboard stops. The same menu remains usable at real 200% browser zoom.
4. In Home, tab through search and reading links, Governance Outlook controls and text equivalents, the DRep band, all Recent activity links, both Learn links and GovTool, then the footer. At 1536 px the Recent activity column is traversed before the Learn/GovTool side column. Do not tab row-by-row across the two columns.
5. On the reading pages, use Contents links and verify the selected section changes. The CIP reader traverses Contents, the document and its appended workstreams/history, then the right-hand source metadata. CSS preserves the drawn source-card positions at every width, without duplicating controls. On system pages, use recovery search, retry or Home actions. Loading announces a status; the error state exposes its warning/status and retry. These are DOM and keyboard checks, not evidence of how VoiceOver or NVDA speaks them.

**Remaining acceptance:** run the same landmarks, headings, menus, chart text equivalents, column order, loading/error announcements and recovery journeys with VoiceOver/Safari and NVDA/Firefox. Record their actual OS/browser/screen-reader versions and any findings here. Do not mark these rows passed on the strength of axe or the keyboard tests. Remote CI and deployed Preview verification are separate from the local results above.

### 11.4 Recent activity in the timeline presentation, written at revision 2387 (29 November 2026)

- **Written.** Page `08 Home`: all 29 boards replaced. Page `12 Prototype`: `Home`, `Home (signed in)` and `Pulse (to build)` replaced; the other 149 boards of that page were compared object by object with the read before the write and are unchanged. Board ids, the order of the layers and the four flows are unchanged. Live went from revision 2355 to 2387, one board for each revision. Page `16 Activity and governance` and the library were not written.
- **How it was drawn.** With the generator that drew the Timeline boards: the same functions draw the entries on both pages. Page 08 of the live file equalled the generator's build before the change (29 of 29 boards), so no hand edit was overwritten.
- **Read back.** The 32 boards equal the build by type, name, box, text, fill and text style link; the three prototype boards carry 95 hotspots.
- **Penpot's own render, revision 2387.** 18 boards: Home at 1280 (light, dark, loading, error, stale, owner, Japanese, Swahili, Vietnamese), 768, 1536, 375 (light, dark, loading, error, German, Chinese) and the prototype's `Home`. 2,310 text blocks measured against their boxes: none is wider or taller than its box. Looked at by eye: the activity section at 1280 light, 375 dark and 375 Chinese.
- **Standalone prototype.** One HTML file with the same seven entries and the five states (default, loading, could not load, stale, nothing yet), at 1536, 1280, 1024, 768, 375 and 320 px in light and dark: 60 renders in Chromium, none scrolls sideways, no text is clipped outside the designed line limits, computed text contrast is at least 4.5:1. 58 scripted checks pass, among them Try again by keyboard, tab order in source order at five widths and the side column staying in view at 1536 px.
- **Not checked.** A screen reader; zoom to 200%; forced colours; contrast of the rail, marks and badge shapes; the five other languages for wording (the Timeline's strings are reused as they stand; "No recent activity" exists in English only in the prototype); clicks in Penpot's viewer on the two prototype boards. No independent design review.
- **Not drawn.** The nothing-yet state; Pulse; an entry whose reference is incomplete, on the home page (the Timeline boards draw it).
- **Not done.** The built home page ([#264](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/264)) still shows the earlier rows. Build tickets were filed on 29 November 2026 after Darlington's go-ahead: the API fields, the home page rebuild and the Pulse feed. Page `00 Read me` of the Penpot file does not mention this change.

### 11.5 Language review record (#270)

Community review happens in Weblate (<https://translate.2lovelaces.com/projects/1694-io/>), decided by Darlington on 30 November 2026. A language counts as reviewed when this phase's keys are approved there: the `shell`, `home`, `homeOpening`, `homePanels`, `learn`, `cipReader`, `cipHistory`, `system`, `comingLater`, `common`, `ui`, `feedback`, `notificationMenu` and `footer` namespaces, and the "Home" and "Sign out / switch wallet" strings. Terms follow the glossary of [#459](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/459). Ongoing workstreams and History of the conversation stay in English.

| Language | Reviewer | Approved in Weblate |
| --- | --- | --- |
| German | Not yet | Not yet |
| Japanese | Not yet | Not yet |
| Swahili | Not yet | Not yet |
| Chinese (Simplified) | Not yet | Not yet |
| Vietnamese | Not yet | Not yet |

On 1 December 2026 Weblate held no approved string in any of the five languages, and the home panel strings had no screenshot attached. The drafts reach Weblate when this change merges into `release/2.0.0`; the `weblate_screenshots` job attaches screenshots after a release build.

Drafts that most need a reviewer's eye: Swahili "Mapigo" for Pulse and "Takwimu" for Analytics; German "Puls" for Pulse; Vietnamese "Nhịp đập" for Pulse; the German home panels use the formal "Sie", as the About DReps page does.

## Shared activity library, 4 December 2026 (#551)

Darlington approved exclusive editing and the current main-file Home/Timeline sources on 4 December 2026. Their named activity parts are now instances of the optimized shared library, not the older optimized Home/Timeline copies. For these new parts, main-file `11 Library` is no longer canonical. Native variants preserve the existing DRep/time options and presentation differences; existing own-Timeline vote times are retained.

[The implementation contract](551-pulse-library-contract.md) records the exact source revisions, component counts, guards, native checks and remaining validation/propagation limits. [The component manifest](assets/pulse-library-components.json) lists each main and its actual use counts. No application behaviour, title typography, content or painted geometry was redesigned.


## Analytics library additions, 4 December 2026 (#488)

The optimized shared library is canonical for the Analytics additions; main-file page `11 Library` contains a local mirror. The 26 native variants cover Analytics-current Header, chart/table Chart card, five 10 px Series marks, both View switch choices and outlined Derived/Curated badges, in both themes. Ten `data-1` to `data-5` styles alias the existing five roles. The main Analytics page's 125 detached desktop/wide headers and 15,733 series paint references are linked without changed paint. Only opaque series paints may bind to the data styles: Penpot's colour sync copies a style's opacity into each referring paint, so the 665 translucent band/area fills linked by the first write must be unbound before merge. [The authoring contract](488-analytics-library-contract.md) records revisions 3347/38, native evidence and the remaining full-file validation gate. [Draft MR !855](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/855) changes no application code.
