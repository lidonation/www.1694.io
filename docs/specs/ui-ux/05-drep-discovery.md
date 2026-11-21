# 05 — DRep discovery, search and filters

Design specification for [#239](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/239). Design only: nothing here changes application code. Where this document proposes behaviour the site does not have today, it says so, and section 10 lists every such point as a decision for implementation.

- Penpot file "1694.io 2.0", page `14 DRep discovery`, revision 485.
- Builds on [03 — design system and shell](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/docs/specs/ui-ux/03-design-system-and-shell.md), [04 — wallet sign-in, ownership and account states](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/docs/specs/ui-ux/04-wallet-and-ownership.md) and the [redesign brief](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/docs/specs/ui-ux/01-redesign-brief.md) (finding F14 and the journey "find and assess a DRep").
- Code baseline: `dev` at `7c362045951b`, read on 18 November 2026.
- Status: reviewed and decided by Darlington on 18 November 2026 (section 14). No independent design review.

## 1. What exists today

| Area | Today | Source |
| --- | --- | --- |
| Route and state | `/dreps/list`. Everything is in the URL: `s`, `page`, `sort`, `order`, `on_chain`, `include_retired`, `campaign`, `type` | [`dreps/list/page.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/app/%5Blocale%5D/dreps/list/page.tsx#L10-33) |
| Heading | "Available DReps" at display size, with a "Learn about DReps" link to `/dreps` | [`page.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/app/%5Blocale%5D/dreps/list/page.tsx#L48-51), [`DRepOverviewLink.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/molecules/DRepOverviewLink.tsx) |
| Metrics | Six cards: registered DReps, active DReps, governance actions, voting power, live stake, registered stake addresses | [`DRepsMetrics.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/atoms/DRepsMetrics.tsx#L33-66) |
| Search | One field, "Search...", applied after a pause in typing; resets to page 1. The API matches the DRep ID, its hex form and the name, with some tolerance for typing errors | [`DRepTableSearch.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/atoms/DRepTableSearch.tsx#L15-24), [`governance.service.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/backend/src/governance/governance.service.ts#L83-93) |
| Filters | A menu with On-chain (Active, Inactive), Campaign (Claimed, Unclaimed), Type (Scripted DReps) and Include retired. Applied filters show as dark chips | [`DRepListFilters.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/molecules/DRepListFilters.tsx#L160-290), [`DRepFilterChips.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/atoms/DRepFilterChips.tsx#L14-58) |
| Sort | A menu of four measures, each "Highest to Lowest" or "Lowest to Highest": voting power, live stake, delegators, votes. The API also accepts `name` and `updated` | [`DRepTableSearch.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/atoms/DRepTableSearch.tsx#L43-74), [`getSortColumn`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/backend/src/governance/governance.service.ts#L768-783) |
| Saved choices | When the URL has no filters or sort, the last ones used on this device are read from local storage and applied | [`DRepListFilters.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/molecules/DRepListFilters.tsx#L43-58), [`ListSort.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/molecules/ListSort.tsx#L44-56) |
| Table | One wide table that scrolls sideways on small screens. The first column holds the picture, the shortened ID with a copy button, the name as an outlined chip, status chips and a "Votes: N" chip. Then voting power, live stake with its change, and delegators | [`DRepsTable.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/molecules/DRepsTable.tsx#L76-325) |
| IDs | Shortened with seven dots in the middle, to 5 or 10 characters each side. Copying shows a "Copied!" toast | [`convertString`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/lib/utils.ts#L19-29), [`handleCopyText`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/lib/utils.ts#L115-124) |
| Automatic options | "Always Abstain" and "Always No Confidence" are rows in the same table, with a "Voting Option" chip and no picture or vote count | [`drepDisplay.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/lib/drepDisplay.ts#L3-16) |
| Loading, empty, error | Six grey bars while loading; "No DReps to show for now..."; "Oops!!! An error occurred… Please refresh the page or try again later" with no button | [`DRepsTable.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/components/molecules/DRepsTable.tsx#L326-362) |
| Pages | 24 DReps per page. The response carries the rows and the page counts, and nothing about when the data was last updated | [`drep.service.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/backend/src/drep/drep.service.ts#L71-101) |
| Into a profile | A row link opens the profile on the tab last used for that DRep | [`lastDrepTabNavigation.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/lib/lastDrepTabNavigation.ts#L4-30) |

## 2. What the page is for

Someone arrives to find a DRep they already know of, or to compare DReps before delegating. The page answers, in this order: is this the right DRep (name, then ID), are they still doing the job (status), and how much weight do they carry (voting power, delegators, votes). Everything else belongs on the profile.

The page is titled "DReps", not "Available DReps", and opens with one sentence on what a DRep does and a link to "What is a DRep?" (the About DReps page, `/dreps`).

## 3. Page anatomy

Top to bottom, on `Directory — 1280 — light`:

1. Header with DReps selected, and the breadcrumb Home / DReps.
2. Title ("DReps", the page's `h1`, in `title-xl`), lead sentence and the "What is a DRep?" link.
3. The governance figures (section 3.1), then the source badge and "Epoch N · updated M minutes ago".
4. Search, with Sort by on the right.
5. Filters.
6. The result count ("1,204 DReps", "37 DReps match", "2 DReps match “lovelace”").
7. The list, then pagination with "Page 1 of 51 · 24 per page".
8. Footer.

Headings follow spec 03, section 2.2.1, which holds the outline of this page: one `h1`, then `h2` for the governance figures, the filters and the results, then `h3` for a DRep card's name below 1024 px.

### 3.1 Governance figures

Five figures, chosen by Darlington on 18 November 2026. The first two repeat the home page's Governance Outlook so the two pages agree.

| Figure | What it shows | Data today |
| --- | --- | --- |
| Active / registered DReps | Both counts, a bar and the active share | Served by the metrics API |
| Voting power | The total, one stacked bar, and three rows: delegated to DReps, always abstain, always no confidence, each with its share and amount | The total is served. The three-way split is the one planned for the home page ([#261](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/261)) |
| Voting power concentration | The share of the voting power delegated to DReps that the largest 10, 25, 50 and 100 DReps hold, as four bars. The two automatic options are left out, since they are not DReps | **Not served.** It can be computed from the per-DRep voting power the list already holds |
| Addresses delegating to DReps | One count: the distinct stake addresses that delegate to a DRep. **Label decided 21 November 2026** (section 15, row 1); it was "Registered stake addresses", which the number never measured | Served by the metrics API. The existing query is kept; only the label changes |
| DRep turnout | The share of active DRep voting power that voted, averaged over the governance actions that closed in the last 6 epochs. Measured by voting power, not by head count, because voting power is what an action's threshold counts | **Not served.** Needs each closed action's votes joined to voting power; the query was not traced |

Layout: three columns from 1024 px, two columns from 768 px. Below 768 px only the first figure and the voting power total show, with "Show all figures" to open the rest (`Directory: all figures`), so the list stays within reach of the first screen.

DRep turnout, with its window of 6 epochs, was confirmed by Darlington on 18 November 2026 as the "DRep votes on actions" figure.

## 4. One DRep in the list

| Part | Rule |
| --- | --- |
| Name | First, in `body-strong`. One line in the table, cut with an ellipsis; two lines in the card below 768 px. Shown as written by the DRep, in its own language and script. With no name: "No name provided" in the secondary colour, and the ID carries the identity |
| ID | Second, in the mono face: the CIP-129 ID shortened to the first 13 and last 5 characters with a single ellipsis (`drep1y2x7w0qk…k9qf4`). Never the only way to tell two DReps apart by colour or position |
| Picture | 40 px circle. The DRep's picture when their metadata has one; otherwise their initials; a dash when there is no name |
| Status | A badge with a mark and a word: Active (success), Inactive (neutral), Retired (danger, shown beside Inactive and only when retired DReps are included), Script-based (info) |
| Automatic options | "Always abstain" and "Always no confidence" stay in the list, since they hold real voting power, and carry their own theme so they cannot be mistaken for a DRep: the row is tinted with the accent colour and has an accent bar on its leading edge, a square accent-outlined mark replaces the picture, and it carries the line "Not a person: a fixed vote on every action", the badge "Automatic option", no ID, no copy button, and a dash for votes |
| Your DRep | For a signed-in person who delegates, their DRep's row is tinted with the primary colour, has a primary bar on its leading edge and a solid "Your DRep" badge before the status. One row at most. If they delegate to an automatic option, that row carries the badge and keeps its own theme |
| Voting power, live stake | Right-aligned, mono, shortened to two decimals with a unit: ₳ 312.40M, ₳ 4.38B. The exact figure is available on hover and focus and to assistive technology, as today |
| Live stake change | Under the live stake, with its sign: +1.25% or -0.4%. Colour repeats the sign and is never the only signal. Nothing is shown when the change rounds to zero |
| Delegators, votes | Right-aligned, mono, with thousands separators. Votes is its own column, not a chip in the name cell |

The whole name cell opens the profile. The copy button and the ID are separate controls inside the row and do not open it.

## 5. Search, filters, sort and pages

The URL stays the single record of what is shown, with today's parameter names, so every view can be linked and shared.

| Control | Parameter | Values | Default |
| --- | --- | --- | --- |
| Search | `s` | Free text: a name, part of a name, a DRep ID or its hex form | Empty |
| Status | `on_chain` | `active`, `inactive` | Any |
| Profile | `campaign` | `claimed`, `unclaimed` | Any |
| Type | `type` | `has_script` | Any |
| Include retired DReps | `include_retired` | `true` | Off |
| Sort by | `sort` and `order` | `voting_power`, `live_stake`, `delegators`, `votes`, each `desc` or `asc` | `voting_power`, `desc` |
| Page | `page` | A number | 1 |

- **Search** keeps today's behaviour: it applies after a short pause in typing and returns to page 1. The field says what can be searched, "Search by name or DRep ID". With a query in it, a clear button empties it.
- **Filters from 1024 px** are three select buttons and a checkbox in one row. Each select shows its own value ("Status: Inactive"), so no separate chips are needed. "Clear filters" appears when any filter or a search is applied. Board `Directory: filters open` shows the Status menu.
- **Filters below 1024 px** are one "Filters" button, which carries the number applied ("Filters · 2") and opens a sheet with the same four controls as radio groups and a checkbox. The sheet's main button says how many DReps the choice will show ("Show 37 DReps"). Applied filters then appear under the toolbar as chips that can be removed one at a time, with "Clear filters".
- **Sort** is one select with eight named options, for example "Voting power, high to low" and "Delegators, most first", in place of today's four groups each with "Highest to Lowest". From 1024 px the column headings also sort, and the sorted column carries an arrow. Board `Directory: sort open`.
- **Pages**: Previous, page numbers and Next from 768 px; Previous, "Page 1 of 51" and Next below. Changing page moves focus to the result count and scrolls to the top of the list.

Changing any control updates the list without a full page load and announces the new result count.

## 6. Width

| Width | List | Columns |
| --- | --- | --- |
| From 1536 px | Table, 68 px rows | DRep, Status, Voting power, **Share of power**, Live stake, **Change**, Delegators, Votes (section 6.1) |
| 1024 to 1535 px | Table, 68 px rows | DRep, Status, Voting power, Live stake, Delegators, Votes |
| 768 to 1023 px | Table, 92 px rows | DRep with status under the ID, Voting power, Delegators. Live stake and votes are on the profile |
| Below 768 px | One card per DRep | Picture, name, ID with copy, status, then Voting power, Live stake, Delegators and Votes as label and value pairs |

Nothing scrolls sideways at any width.

### 6.1 At 1536 px

Decided by Darlington on 19 November 2026: the large-desktop tier of 1536 px applies to every page (spec 03, section 2.4). Boards [`Directory — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=ca2ad5dd-7fbf-50fd-a44f-84646ad92298&board-id=9fe4e4e3-78ad-5292-a214-0b363a2a7171) and [`Directory — 1536 — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=ca2ad5dd-7fbf-50fd-a44f-84646ad92298&board-id=8d247333-10cf-55cf-a871-c73d9fafba14).

**What the width is for: two more columns of the table, and room for long names.** Neither needs data the page does not already have.

| Part | Rule at 1536 px |
| --- | --- |
| Title, lead, What is a DRep? | At the 48 px margin; the lead keeps its measure |
| Governance figures | Three columns, as from 1024 px, each a third of the 1440 px content. No sixth figure is added |
| Search, filters, Sort by | Unchanged: search at the left, Sort by at the right edge of the content, the filter row under the search |
| DRep column | 484 px for the name instead of 404 px, so fewer names are cut. Still one line with an ellipsis |
| **Share of power** (new column) | The row's voting power as a percentage of all voting power, the Governance Outlook total, automatic options included: 44.7% for Always abstain, 3.19% for the first DRep. Two decimals below 10%, one from 10%, "<0.01%" for a share that rounds to nothing, "0%" for none. Right-aligned, mono. Derived in the browser from the row's voting power and the total already shown above the list; it sorts as Voting power does, so its heading is not a sort button |
| **Change** (new column) | The live stake change that sits under the live stake below 1536 px, in a column of its own: "+1.25%", "-0.4%", and a dash when it rounds to zero. Sign first; colour repeats the sign. Not a sort button: the API has no sort by change |
| Voting power, Live stake, Delegators, Votes | As at 1280 px. With the change in its own column every figure of a row is on one line |
| Rows, pages | 68 px rows and 24 a page, unchanged |
| Order of columns | DRep, Status, Voting power, Share of power, Live stake, Change, Delegators, Votes. Each new column stands right of the figure it explains |
| Assistive technology | Both are ordinary columns with a heading cell. Share of power is announced as a percentage of all voting power |

States at 1536 px, written and not drawn: first load and loading the next page show a placeholder in all eight columns; search results, filters applied, filters open, sort open, no matches, could not load, stale data, names unavailable, ID copied, full ID shown and your DRep marked are the 1280 px states in the wider table. The filter panel and the sort menu keep their widths.

**Decided by Darlington, 20 November 2026 ("drep and automatic options"):** Share of power is a share of total voting power including the automatic options, that is, delegated to DReps plus Always abstain and Always no confidence, the total the Governance Outlook shows. Build ticket [#356](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/356).

Checks for these boards are in spec 03, section 11.1 (revision 880).

## 7. States

| State | Board family | What is drawn |
| --- | --- | --- |
| Default | `Directory` | Page 1, sorted by voting power. The sample rows cover a long name, no name, a name in Japanese, a script-based DRep, an inactive DRep and both automatic options |
| Search results | `Directory: search results` | The query in the field with a clear button, the count naming the query, Clear filters. One page, so no pagination |
| Filters applied | `Directory: filters applied` | Status: Inactive and retired DReps included. A retired DRep carries both badges |
| Filters open | `Directory: filters open` | The Status menu from 1024 px; the filter sheet below |
| Sort open | `Directory: sort open` | The eight options with the current one checked |
| First load | `Directory: first load` | The title and controls are present. Figures and rows are placeholders that mirror the layout, with "Loading DReps…" |
| Loading the next page | `Directory: loading the next page` | The toolbar and the three figures stay. Rows are placeholders with "Loading page 2…". The previous rows are not left on screen as if they were the new page |
| No matches | `Directory: no matches` | "No DReps match", a sentence naming the query and what to try, and Clear filters. The applied filters stay visible above |
| Could not load | `Directory: could not load` | "We could not load the DReps", that the search and filters are kept, and Try again. The figures show dashes. The header, title and footer still work |
| Stale data | `Directory: stale data` | The rows stay. A "Data may be stale" badge beside the source, one sentence, the epoch and time of the last update, and Check again. When it shows is in section 7.1 |
| Names unavailable | `Directory: names unavailable` | A warning that names and pictures could not be loaded while IDs, status and figures are current. Rows show "Name not loaded" and the ID. **When the warning shows** (decided 21 November 2026; section 15, row 2): when at least half of the rows on the page are unavailable. Below that, only the rows are marked |
| ID copied | `Directory: ID copied` | A "Copied" badge replaces the copy button on that row for two seconds, and is announced |
| Your DRep marked | `Directory: your DRep marked` | Signed in. The row of the DRep the person delegates to carries the theme in section 4 |
| Your DRep on another page | `Directory: your DRep on another page` | Signed in, and the DRep is not among the rows shown. A tinted note above the list names them, with "Open their profile" |
| All figures | `Directory: all figures` | 375 px only: the five governance figures opened |
| Full ID shown | `Directory: full ID shown` | A small panel under the ID with the whole CIP-129 ID in the mono face, wrapped at 375 px, and Copy DRep ID |

### 7.1 When data is called stale

Decided by Darlington on 18 November 2026: two epochs (ten days) as the outer limit, with a shorter rule beside it. The data is stale when either is true:

- the last successful update is more than 24 hours old, or
- the list's epoch is two or more behind the chain's.

The reason: voting power, active status and delegator counts change at every epoch boundary, so a list ten days old can be wrong for two boundaries before anything says so. How often the data updates was not confirmed, so 24 hours is a starting figure to adjust in implementation. The 24-hour rule catches a stopped update within a day, and does not fire at an epoch boundary while the update catches up. The home page uses the same rule (decided 21 November 2026; section 15, row 3, and [spec 03, section 5.3](03-design-system-and-shell.md#53-decisions-by-darlington-21-november-2026)). Either rule needs the update time and epoch in the response (section 10, point 12).

## 8. Copying and reading an ID

- The copy button always copies the whole ID, never the shortened form. Its accessible name is "Copy DRep ID" followed by the DRep's name.
- The confirmation is shown on the row where the button was pressed, not as a toast elsewhere on the page.
- Pressing or focusing the shortened ID opens the full-ID panel. Escape or pressing outside closes it and returns focus to the ID.

## 9. Into a profile and back

Opening a DRep goes to their profile ([#240](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/240)). Coming back, by the DReps link in the breadcrumb or by the browser's Back button, returns to the same search, filters, sort order, page and scroll position, with focus on the row that was opened. The profile is not designed yet; the prototype uses a placeholder board to show the way back.

A profile opened from a shared link has no list behind it; its DReps breadcrumb link goes to the directory with nothing applied.

## 10. Decisions for implementation

Each is a change from today's behaviour that this design assumes. None is made by this ticket.

| # | Proposed | Today |
| --- | --- | --- |
| 1 | The title is "DReps" with a lead sentence | "Available DReps". A test asserts that text ([`drepListPage.test.js`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/7c362045951bdb131d57c79a429dc7740ff60a93/frontend/src/tests/app/drepListPage.test.js#L52-66)) |
| 2 | Five governance figures above the list (section 3.1), two of them new and needing data | Six metric cards |
| 3 | Selects in a row from 1024 px; one sheet with a count below | One filter menu at every width |
| 4 | One sort select with named options; sortable column headings | A grouped sort menu; headings show an arrow but do not sort |
| 5 | A card per DRep below 768 px and a three-column table to 1023 px | One table that scrolls sideways |
| 6 | The URL alone decides what is shown | Old filters and sort are re-applied from local storage when the URL has none |
| 7 | Votes is a column; the name is plain text, not a chip | "Votes: N" chip and an outlined name chip in the first cell |
| 8 | The full ID can be read in place | Only by copying it |
| 9 | The copy confirmation is on the row and announced | A toast |
| 10 | Automatic options are explained in the row | A "Voting Option" chip with a tooltip |
| 11 | Loading another page, no matches and could-not-load each have a designed state with a way forward | Grey bars; "No DReps to show for now..."; "Oops!!!" with no button |
| 12 | Stale data is flagged | Not possible: the list response has no update time or epoch. **Data requirement:** add them to the list response, or reuse the `updatedAt` planned for the metrics API in [#261](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/261) |
| 13 | Names unavailable is told apart from "no name provided" | Not possible: a DRep whose metadata failed to load looks the same as one with no name. **Data requirement:** a flag per row, or one for the page, saying metadata could not be fetched |
| 14 | IDs are shortened with one ellipsis, 13 and 5 characters | Seven dots, 5 or 10 characters each side |
| 15 | Automatic options have their own row theme | A chip |
| 16 | A signed-in person sees their DRep marked, or named above the list when it is not on the page | Nothing. The current delegation is already fetched for other pages by `useGetAdaHolderCurrentDelegationQuery` |

## 11. Coverage and exceptions

89 boards on page `14 DRep discovery`.

| What | Boards |
| --- | --- |
| 15 states, each at 1280 px light, 375 px light and 1280 px dark | 45 |
| Four states (default, filters applied, filters open, no matches) also at 768 px light and 375 px dark | 8 |
| Three states (default, filters open, no matches) in German, Swahili, Vietnamese, Japanese and Chinese at 1280 and 375 px light, and each once in dark (Japanese, German and Chinese in turn) | 33 |
| All figures, at 375 px light and dark | 2 |
| Placeholder for the profile, used only by the prototype | 1 |

The coverage is narrowed in the same way Darlington accepted for #238 on 17 November 2026:

- 768 px light and 375 px dark are drawn for four states: the default, filters applied, filters open and no matches.
- Six languages are drawn for three states (the default, filters open and no matches). The other states are English only.
- All translated strings are drafts by the assistant and have not been read by a native speaker. One known inconsistency to settle in that review: German has "Stimmgewicht" in the figures (from the home page) and "Stimmkraft" in the table.
- Boards show 8 sample rows, or 6 at 375 px in the less common states. A real page holds 24.
- Hover and focus are not drawn per row; they follow the Table and Button components of the library.
- "Your DRep" is drawn for a DRep. The case of delegating to an automatic option is described in section 4 and not drawn.

## 12. Penpot source and prototype

| What | Where |
| --- | --- |
| Page `14 DRep discovery` | `ca2ad5dd-7fbf-50fd-a44f-84646ad92298` |
| Page `12 Prototype` | `6777a122-d2ec-582c-86e2-35ba65969e18` |
| Board names | `<state> — <width> — <theme>` with a language suffix on the translated boards |

**The full prototype** is the flow "1694.io from the home page" on page `12 Prototype`; open the file in View mode. Penpot links boards on one page only, so that page holds a copy of each screen at 1280 px light, now 41 boards with 578 click targets. Since revision 485 it joins the pages that were separate before:

- The DReps item in the header, "Browse all DReps" and the home search open the real directory in place of a placeholder.
- A row opens the profile placeholder. "Back to DReps" there returns to the board the person came from, with Penpot's previous-screen action.
- "Delegate to this DRep" on the profile placeholder runs the delegation steps from spec 04 and ends back on the profile.
- The wallet button in every header opens sign-in. Finishing sign-in leads to a signed-in home page, and from there to the directory with "Your DRep" marked.
- The close button of every modal goes back one screen.

Limits of the prototype: one control has one destination, so each control shows one path. Choosing a sort option returns to the default board. A prototype copy is included only if it can be reached from the home page, so the recovery states (first load, no matches, could not load, stale data, names unavailable) and the less common wallet states are not in it; they are on pages 13 and 14, whose own flows still work ("Find a DRep: search, filter and open a profile", "Directory: recover when the list cannot load", and the three flows of page 13). Pressing Delegate while signed out goes straight to the confirmation; the sign-in detour of spec 04 is not shown on that path.

Eight icons were added from Lucide 0.460.0 for this page: copy, sliders-horizontal, chevron-left, chevron-right, arrow-down, arrow-up, arrow-left and info. Three are used on the boards so far: copy, info and arrow-down.

## 13. What has and has not been checked

Checked on 18 November 2026 on Penpot revision 485.

| Check | Result |
| --- | --- |
| Boards rendered by Penpot's own renderer | All 89 boards of page 14 and all 41 of page 12. The assistant looked closely at about ten of the redrawn boards, across both themes, three widths and three languages; not every board was read |
| Structure | The structural audit and Penpot's own file validation report no errors |
| Containment, target size, overlap and contrast | Pass for the whole file: 134,421 checks, none failed, of which 26,628 are contrast samples. Text under an open menu or panel is reported as overlapping by the generator; that is the menu covering the list, as intended |
| Text fits its box | Pass, measured two ways: from the font files (24,400 texts in the whole file) and in Penpot's render of pages 12 and 14 (11,019 texts, none taller or wider than its box) |
| Library | 1,315 component copies on page 14; no broken colour, text-style or component reference. 96% of fills and strokes are library colours and 87% of text is a library text style |
| Prototype, page 12 | 20 clicks made in Penpot's viewer along two paths that cross pages, all landing on the right board: home, sign-in and close; directory, profile, back; delegation from confirmation to confirmed; and sign-in through to the signed-in home page and the marked directory. The other click targets were checked by structure only (every destination exists and can be reached from the home page) |
| Prototype, page 14 | 16 of the 26 click targets were clicked at revision 420. They were not clicked again after the redraw |
| Other pages | Before writing, every other generated page was compared with the file in Penpot shape by shape and matched, so no hand edits were overwritten. Page 03 is not generated and was not touched |

Not checked, or not possible in Penpot:

- No independent design review of this page.
- No native-speaker review of the translated strings.
- Focus order, announcements of the result count and of "Copied", and focus return after closing a menu or coming back from a profile are written as requirements and cannot be executed in a design file.
- The sample figures are invented, including the concentration and turnout percentages. Whether real names, IDs and amounts fit was checked only with the samples drawn, which include an 88-character name.
- The search description in section 1 was read from one code path of the API. Search ordering was not traced.
- Whether the API can produce the concentration and turnout figures at an acceptable cost was not tested.

## 14. Decisions by Darlington, 18 November 2026

| Question | Decision |
| --- | --- |
| Automatic options in the list | Kept, with their own theme so they stand out (section 4) |
| Re-applying saved filters and sort | Stopped. The URL alone decides (section 10, point 6) |
| Figures above the list | Active / registered and the voting power breakdown repeated from the home page, plus voting power concentration (top 10, 25, 50, 100), registered stake addresses (labelled "Addresses delegating to DReps" since 21 November 2026; section 15, row 1) and one figure on DRep voting (section 3.1) |
| Marking the signed-in person's DRep | Yes, clearly but not heavily (section 4) |
| Prototype | Wired in full, across pages (section 12) |
| Stale threshold | More than 24 hours since the last successful update, or two or more epochs behind (section 7.1) |
| Fifth figure | DRep turnout over the actions that closed in the last 6 epochs (section 3.1) |

## 15. Decisions by Darlington, 21 November 2026

Each row is the question put to him and his answer in his words.

| # | Question | Answer | Applied as |
| --- | --- | --- | --- |
| 1 | Addresses figure: keep the query and label it "Addresses delegating to DReps"? | "yes" | **Decided.** The fourth figure of section 3.1 keeps its number and is labelled **"Addresses delegating to DReps"**. The existing query counts the distinct stake addresses that delegate to a DRep, which is not the number of registered stake addresses, so the label changes and the query does not. The boards on page 14 still read "Registered stake addresses" until they are next redrawn; the build uses the decided label, in all six languages |
| 2 | "Names could not be loaded" warning: shown when at least half the rows on the page are unavailable? | "Yes" | **Decided.** The page-level warning of the Names unavailable state (section 7) shows when at least half of the rows on the page shown have metadata that could not be loaded. With fewer, there is no page-level warning and each such row shows "Name not loaded" on its own. Half counts: 5 of 10 rows shows the warning, 4 of 10 does not |
| 3 | Stale data on home: the directory's rule, over 24 hours or two or more epochs behind? | "Yes, the directly's rule" (the directory's rule) | **Decided.** The home page uses the rule of section 7.1 unchanged. One shared rule and one pair of constants for both pages ([spec 03, section 5.3](03-design-system-and-shell.md#53-decisions-by-darlington-21-november-2026)) |

Decided the same day for the profile and repeated here because the directory shows the same two columns: **voting power** is the stake counted at the last epoch boundary, and **live stake** is the stake delegated now ([spec 06, section 15.7.2](06-profiles-and-metadata.md#1572-voting-power-and-live-stake)). **DRep turnout** (section 3.1) keeps its own window, the governance actions that closed in the last 6 epochs, and its own label; the "since registration" window decided for a DRep's participation on its profile ([spec 06, section 15.7.1](06-profiles-and-metadata.md#1571-participation-since-registration)) does not change it.
