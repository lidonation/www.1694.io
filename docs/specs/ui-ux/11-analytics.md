# 11 — Analytics

Design specification for [#272](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/272) and, for the Governance actions, Voting bodies and Delegation tabs, [#489](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489). **Design only.** No route, endpoint, query, chart code or translation file is implemented by this document.

| | |
| --- | --- |
| Ticket | [#272](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/272) (the frame, Treasury, DReps); [#489](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489) (Governance actions, Voting bodies, Delegation); [#490](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/490) (naming the donor of a donation, section 5.2) |
| Status | Drawn; the choices of section 15 were approved by Darlington on 2 December 2026. All five tabs are drawn. The Governance actions, Voting bodies and Delegation tabs were drawn on 2 December 2026 in [#489](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489) (section 7) and **approved by Darlington the same day** (section 15, items 12 to 16). Translations are unreviewed drafts; the #483 human review register is in section 17 (added 4 December 2026).  Naming the donor of a donation was drawn on 3 December 2026 in [#490](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/490) on the ten decisions of section 5.2.1; its defaults and the stake-key question were decided by Darlington the same day (section 15, items 17 to 23) and its build tickets are filed (section 13.2). No accessibility conformance and no implementation is claimed |
| Code baseline | Design baseline: `release/2.0.0` at `46ce5d92`, read 2 December 2026; localization review-register baseline: `348de8fe`, read 4 December 2026 |
| Governing references | [Brief](01-redesign-brief.md), [shell, tokens and home](03-design-system-and-shell.md) (sections 2.4, 5 and 6.3), [directory figures](05-drep-discovery.md) (section 3.1), [tabs as routes](07-activity-and-governance.md) (section 3), [governance actions](14-governance-actions.md), [groups](15-mbos-and-groups.md) |
| Design source | Penpot file `1694.io 2.0`, page **`27 Analytics`** ([open](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=07d5a791-a537-5f7d-ae68-b38ef48233ee)), written at revisions 3090 to 3129: 130 boards, 51,272 objects. Prototype page `12`, revision 3130. The file was at revision 3089 before this ticket. [#489](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489) added 150 boards (59,087 objects) to the same page at revisions 3132 to 3176 and three boards to page `12` at revision 3177; the page now holds 280 boards. On Darlington's approval, 62 boards of #272 were redrawn in place at revisions 3178 to 3239 and the prototype's DReps board at 3240 (section 14.6) |
| Chain figures on the boards | Read from Koios on 2 December 2026, epoch 671: treasury, reserves, fees and deposits per epoch (`totals`), registered DReps and their voting power per epoch (`drep_epoch_summary`), treasury withdrawal actions (`proposal_list`), and since revision 3178 the voting power on the two automatic options (`drep_voting_power_history`), so the DReps tab's Voting power card is real. Every other series on the boards is sample data and carries a "Sample data" badge on the board; the badge is not part of the page. For [#489](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489), read from Koios the same day: every governance action with its type and the epochs it was submitted, ratified, enacted, expired or dropped (`proposal_list`, 166 actions), the votes on each (`proposal_voting_summary`), staked ada per epoch (`epoch_info.active_stake`), the voting power on the two automatic options per epoch (`drep_voting_power_history`) and the committee's term ends and threshold (`committee_info`). Sample on those boards: committee members' names and the seat history, delegation events, delegators and the size bands |

## 1. Job, scope and boundaries

A visitor arrives from **View analytics** on the home page, or from Analytics in the header, the mobile menu or the footer. They want to see how the treasury, the DReps and governance have changed from epoch to epoch, and to be able to check each number: what it counts, its unit, where it comes from and how fresh it is. No wallet is needed and nothing on the page can be changed by the reader except the period and the view.

In scope: the frame of the page (header, tab row, period, chart-or-table switch, key figures, the anatomy of a chart card and of its table, definitions, every state), and the five tabs in full: Treasury and DReps (#272), Governance actions, Voting bodies and Delegation (#489, section 7).

Out of scope: application code; per-DRep rankings, which stay in the directory ([spec 05](05-drep-discovery.md)); budget proposals and off-chain funding, which have their own pages ([spec 09](09-budget-proposals.md), [spec 15](15-mbos-and-groups.md)) and are reached from the entity pages that "Withdrawals by recipient" links to; downloads and embeds (not asked for; section 15, item 6).

## 2. Routes and what the address carries

Each tab is its own page, as on a profile ([spec 07, section 3](07-activity-and-governance.md#3-route-mapping-and-navigation)). A tab is a link with `aria-current="page"`. "Analytics" is the `h1` on every tab; the tab's name is an `h2` that is not drawn. The address alone decides the tab, the period and the view. Nothing is kept in storage.

| Tab | Route | Drawn |
| --- | --- | --- |
| Treasury | `/analytics` | Yes |
| DReps | `/analytics/dreps` | Yes |
| Governance actions | `/analytics/governance-actions` | Yes, section 7 |
| Voting bodies | `/analytics/voting-bodies` | Yes, section 7 |
| Delegation | `/analytics/delegation` | Yes, section 7 |

Browser title: "Treasury · Analytics · 1694.io", and so on for each tab.

| State in the address | Contract (names are proposals; the build settles them) |
| --- | --- |
| Period | A first and a last epoch, for example `?from=599&to=671`. Absent means the default: the last 73 epochs, about a year. A preset is written as its two epochs, so a shared link shows the same epochs later and does not slide |
| View | `?view=table` shows every chart of the tab as its table. Absent means charts |
| Changing tab | Keeps the period and the view |
| Choosing a period or a view | A new history entry, so Back restores the one before |
| A value that cannot be used | Dropped by replacing the address, with the notice "The period in the address was not recognised and has been dropped: “from=abc”. Showing the last 73 epochs." (`Treasury: period dropped from the address`). A last epoch in the future is clamped to the current epoch without a notice |
| Locale and network | Kept on every internal link, as everywhere on the site |

A tab that is not built yet is **not shown**: the row holds two to five tabs (`Treasury: two tabs built`). A direct visit to the route of a tab that is not built is the site's not-found page.

## 3. The frame

Regions in reading order. Headings follow [spec 03, section 2.2.1](03-design-system-and-shell.md).

1. Shared header with Analytics current, then the breadcrumb Home / Analytics.
2. `h1` **Analytics** (`title-xl`) and one sentence: "How Cardano’s treasury, DReps and governance have changed from epoch to epoch, and where every number comes from."
3. **Source line**, the same component as the Governance Outlook: the badge "Source: Cardano mainnet", then "Epoch 671 · updated 12 minutes ago".
4. **Tab row.** Five links in the decided order: Treasury · DReps · Governance actions · Voting bodies · Delegation. The current tab is marked by weight and an underline bar, not by colour alone. Below 768 px the row is the **Section** select of the profile pages ([spec 07, section 3](07-activity-and-governance.md#3-route-mapping-and-navigation)); `Treasury: section select open` draws it open.
5. **Controls.** "Period" with a select that reads "Epochs 599 to 671", and beside it the length and dates ("73 epochs · 5 December 2025 to 5 December 2026"). "Show as" with a two-part switch, **Charts** and **Tables**. From 1024 px they share one row, the switch at the right; below, the period, its caption and the switch stack.
6. **Key figures** (`h2`, not drawn): four figures for the period on ruled lines with the ledger accent, the look of the Governance Outlook. Four across from 1024 px, two by two below.
7. **Charts** (`h2`, not drawn): chart cards, each with an `h3` title. The first card of a tab takes the full width; the rest stand two to a row from 1024 px and one to a row below.
8. **Definitions** (`h2`, `title-md`): the terms the tab uses, each a term and one or two sentences. Two columns from 768 px, three at 1536 px.
9. Shared footer.

### 3.1 Period

The menu (`Treasury: period menu open`) offers, in this order: Last 30 epochs · Last 73 epochs (about a year) · Since governance began (epoch 508) · All epochs on record · Choose epochs. The chosen entry carries a check. **Choose epochs** opens two labelled number fields, First epoch and Last epoch, the hint "Epochs 209 to 671 are on record." and the button "Show these epochs" (`Treasury: choosing epochs`). A first epoch after the last one marks the first field as an error with "The first epoch must be before the last epoch." and does not apply (`Treasury: epochs not valid`). The menu is 340 px wide and never grows; on a phone it takes the content width. Escape closes it and returns focus to the select.

Epochs, not calendar dates, are the unit of the control because every series is counted once per epoch. Dates are always written beside the epochs.

### 3.2 Charts or tables

One switch for the whole tab. The chosen part is filled and carries a check, so the choice is not shown by colour alone; it is a group of two buttons with `aria-pressed`. In the table view every card keeps its title, unit, badges, sentence and source line and shows the table in place of the chart (section 4.4).

### 3.3 The chart card

Every chart is one card (`surface-raised`, `border-subtle`, radius 8) and always has, in this order:

| Part | Rule |
| --- | --- |
| Title | `h3`, `title-sm`. At its right an information button (44 px target) that opens the definition this chart depends on, in the site's info bubble ([spec 03, section 3.1](03-design-system-and-shell.md#31-info-bubble)); the bubble links to Definitions (`Treasury: a definition open`) |
| Unit line | `caption`, secondary: the unit and what one point is, for example "ada · at the end of each epoch". On a phone a bar chart adds "Each bar is 6 epochs (30 days)" |
| Badges | Only when they apply. **Derived**: calculated by 1694.io from on-chain figures, not read from the chain. **Curated**: entered by hand from a named source. Both are outlined badges with a hollow mark, the look of "not published" in spec 15 |
| Chart, or its table | Section 4 |
| Legend | Only when there is more than one series: the series mark, the name, and the value at the last epoch |
| One sentence | `body-small`, primary colour. It says in words what the chart shows, with the figures: "The treasury held ₳ 1.44B at the end of epoch 671, ₳ 211.3M less than at epoch 599. Its highest point in the period was ₳ 1.67B in epoch 605." **This sentence is the chart's text alternative** and is always visible; it is generated from the same data as the chart |
| Source line | Under a rule, `caption`: "Source: … · On record from epoch N · Updated in epoch N" |

## 4. What a chart must do

The frontend has no chart library. This section says what any chart on the page must do; it does not name a library.

### 4.1 Axes, units and scale

- The vertical axis has three to five round values with their unit in the shortened form (1.5B, 250M, 75%), in `Source Code Pro` 12 px, and a gridline for each. The horizontal axis is epochs: the first and the last of the period always, round steps between (seven labels on a full-width chart, five on a half-width one, three on a phone).
- A line of one quantity may start above zero (the treasury balance does) and then has **no fill under it**. A chart that is filled, stacked or made of bars starts at zero.
- **No chart has two scales.** Where two quantities of different size belong together they are two small charts in one card, one under the other, on the same epochs, each with its own label: In and Out; Enacted in the epoch and Running total.
- Amounts are shortened as on the home page (₳ 5.21B). The full figure is in the reading (4.3) and in the table (4.4).

### 4.2 Series are never told apart by colour alone

| Cue | Rule |
| --- | --- |
| Mark | Each series has a mark of its own shape, in this order: circle, square, diamond, triangle, ring. The mark stands at the last point of the line and in the legend |
| Order | A stacked chart lists its series in the legend in the order they are stacked, bottom first |
| Outline | A derived series is drawn as an outline, not a fill, in bars and in the legend |
| Position | In and Out are separate charts, not colours |
| Words | The sentence under the chart and the table say the same thing without the chart |

Series colours are `data-1` to `data-5`, which take the values of the existing roles `action-primary`, `accent-text`, `status-info`, `text-secondary`, `status-success` in that order (decided 2 December 2026, section 12). A band of a stacked chart is its series colour at 22% with a 2 px line of the full colour on top.

### 4.3 Reading a value

Moving the pointer over a chart, or focusing it and pressing the Left and Right arrow keys, selects an epoch: a vertical line at that epoch and a small panel with "Epoch 650 · ended 22 August 2026" and, for each series, its mark, its name and the **full** figure (`Treasury: reading a value`, `DReps: reading a value`). Home and End go to the first and last epoch; Escape clears. The chart is one tab stop (`role="group"`, labelled by its title); the selected epoch is announced through a polite live region with the same words as the panel. On a touch screen a tap selects the epoch and the panel stays until another tap. The panel keeps inside the card.

### 4.4 The table of a chart

The same figures, newest epoch first, full figures, right-aligned in `Source Code Pro`: Epoch, Ended (the date), then one column per series. Six rows show, then "Show all 73 epochs" opens the rest in place. A real `table` with a caption (the card's title) and column headers. Where a half-width card has four series the date column is left out; on a phone a table of more than three columns becomes one block per epoch with each figure on its own line (`Treasury: as tables — 375`). The turnout chart's table lists actions, not epochs: Governance action, Closed, DRep turnout. Cards that are already a list of figures (Requested, enacted and expired; Net Change Limit; Withdrawals by recipient) are the same in both views.

### 4.5 A wide time series on a phone

The whole period stays on the screen at 375 px; nothing scrolls sideways. A line keeps every epoch, since a line needs no width per point. **Bars are grouped six epochs to a bar** (30 days) and the unit line says so; **the scale is then the scale of the bars drawn**, not of single epochs; the table still lists every epoch. Three epoch labels show. The reading panel takes the top of the chart.

## 5. Treasury tab (`/analytics`)

Key figures: **In the treasury** (the balance at the last epoch, and its change since the first), **Change over the period**, **Withdrawn in the period** (with the number of withdrawals enacted), **Donated in the period**.

| # | Card | Kind | What it shows | Source | Served today | On record from |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Treasury balance | Line, full width | The balance at the end of each epoch | Koios `totals.treasury` (db-sync `ada_pots`) | Current epoch only: [`getMetricsTreasury`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/46ce5d92e/backend/src/miscellaneous/miscellaneous.service.ts#L403) reads Koios when `KOIOS_TREASURY_URL` is set. No history | Epoch 209 |
| 2 | Money in and out | Two bar charts: In (from the reserves, from fees, donations, stacked) and Out (withdrawals) | Per epoch | Section 5.1. Donations are read, not derived. The epoch's income is the change in the balance, plus withdrawals paid, less donations; it is split into "from fees" and "from the reserves" in the proportion of the fee pot to the monetary expansion in that epoch's reward pot. The two parts are **Derived** and outlined | No | Epoch 209 |
| 3 | Withdrawals enacted | Bars per epoch, and the running total as a stepped line under it | Each epoch's enacted withdrawals; the total since governance began | Local `proposals` of type `treasury_withdrawals` with `enacted_epoch`, amounts from [`proposal_withdrawals.amount_lovelace`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/46ce5d92e/backend/src/entities/governance/proposal-withdrawal.entity.ts) | The list and the current total are served; no series | Epoch 507 (first governance action) |
| 4 | Requested, enacted and expired | One stacked bar and four rows | Ada asked for in every withdrawal action, split into enacted, in voting and expired, each with its count | The same two tables, by lifecycle epoch | No totals | Epoch 507 |
| 5 | Withdrawn against the Net Change Limit | A figure, a bar to the limit with the limit marked, a bar of epochs passed, three rows | Withdrawn since the limit's first epoch against the limit | The limit is **Curated**: 500,000,000 ada for epochs 613 to 713, the text of the info action [Net Change Limit: Cardano Treasury (Epochs 613-713)](https://gov.tools/governance_actions/a75645e0871f3dbb6207df867d9bd6a1a3a5befa40d68df6da651db4d6607fbf#0), read 21 November 2026. Withdrawn: as card 3 | No | Epoch 613 |
| 6 | Donations to the treasury | Bars per epoch | Ada donated in each epoch, by the rule of section 5.1 | db-sync: `tx.treasury_donation` summed by the epoch of the transaction's block, plus deposits forfeited to the treasury. Koios `totals` does not carry it (section 8, finding 1) | No | Epoch 507 (Conway) for donations in a transaction; forfeited pool deposits from epoch 209 |
| 7 | Reserves remaining | Line | The reserves at the end of each epoch | Koios `totals.reserves` | No | Epoch 209 |
| 8 | Deposits held | Stacked bands | Stake address, DRep and governance action deposits at the end of each epoch | Koios `totals.deposits_stake`, `deposits_drep`, `deposits_proposal` | No | Epoch 209; the last two from epoch 507 |
| 9 | Withdrawals by recipient | One bar per entity, then "Shared between entities" (only when there is one) and "No recipient linked" | Ada enacted in the period by the one entity the public record ties to the action as its recipient. An administrator's tie (Intersect, AlphaGrowth or Cardano Builder DAO running a budget) never takes the action; an action with several recipients is shown as shared, never split. Each entity's name links to its page | Recipient ties of the treasury-funded entities registry (`entity_governance_actions.role`). The API keeps `byGroup` from the curated table of [UI Build 10.3](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/369) | No | Epoch 571 (first enacted withdrawal) |

The sentence under card 8 says that deposits are returned to their owners and are not treasury money, because the card stands on the Treasury tab.

### 5.1 How ada enters the treasury, and what counts as a donation

Read from the ledger implementation ([`cardano-ledger`](https://github.com/IntersectMBO/cardano-ledger/tree/eac9a8b9b21c07f33a5191bd4294648b2303fc40) at `eac9a8b9`, 2 December 2026). The treasury changes only at an epoch boundary. There are five ways in and one way out.

| # | Way in | Ledger rule | Counted on the page as | db-sync source |
| --- | --- | --- | --- | --- |
| 1 | **The treasury's share of the reward pot.** The pot is the epoch's fees plus the monetary expansion taken from the reserves (`rho` × reserves, scaled down when fewer blocks were made than expected). The treasury takes `tau` of the pot, 0.2 today | [`startStep`](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/shelley/impl/src/Cardano/Ledger/Shelley/LedgerState/PulsingReward.hs#L121-L141) | Income: **from fees** and **from the reserves**, in the proportion of the two parts of the pot | `ada_pots` (treasury, reserves, fees), `epoch_param.treasury_growth_rate` and `monetary_expand_rate` |
| 2 | **Rewards whose account is not registered** when they are paid. They go to the treasury instead of the account. (Rewards a pool did not earn go back to the reserves, not to the treasury) | [`applyRUpdFiltered`](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/shelley/impl/src/Cardano/Ledger/Shelley/LedgerState/IncrementalStake.hs#L95-L127) | Income, with way 1: it is reward-pot money | Not recorded as a row; it is inside the change of `ada_pots.treasury` |
| 3 | **A donation in a transaction.** Since Conway a transaction can carry a treasury donation, paid from its inputs. Donations of valid transactions are added up during the epoch and moved to the treasury at its end | [`updateTreasuryDonation`](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Utxo.hs#L216-L225), [`epochTransition`](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Epoch.hs#L351-L359) | **Donation** | [`tx.treasury_donation`](https://github.com/IntersectMBO/cardano-db-sync/blob/c49b7268a2f33ed0eb2e3341ad8fa15005fddfad/doc/schema.md), by the epoch of the transaction's block; the paying addresses from `tx_in` and `tx_out` |
| 4 | **A governance action deposit that cannot be returned**, because its return account is not registered when the action is enacted, expires or is dropped | [`epochTransition`](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Epoch.hs#L332-L354) | **Donation**, kind "Deposit not returned" | `gov_action_proposal` (deposit, return address, the epoch it ended) with no matching `reward_rest` row of type `proposal_refund` **(check: builder)** |
| 5 | **A stake pool deposit that cannot be returned**, because the pool's reward account is not registered when the pool retires | [`poolReapTransition`](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/shelley/impl/src/Cardano/Ledger/Shelley/Rules/PoolReap.hs#L175-L206) | **Donation**, kind "Deposit not returned" | `pool_retire` and `pool_update` (deposit, reward address) with no refund **(check: builder)** |

Way out: an enacted treasury withdrawal. A withdrawal to an account that is not registered is not paid and **stays in the treasury** ([`applyEnactedWithdrawals`](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Epoch.hs#L213-L246)), so "Out" counts what was paid, and the difference from what was enacted is shown in the table as "Not paid". Before Conway, ada could also be moved between the reserves and the treasury by certificate (db-sync `pot_transfer`); it is shown as its own line in the table for epochs before 507 and is not a donation.

**The rule (decided by Darlington, 2 December 2026):** "Anything that's not coming from inflation or fees that comes from a utxo is considered donation." Ways 1 and 2 are inflation and fees. Ways 3, 4 and 5 come from a UTxO: a donation named in a transaction, or a deposit that was paid from one and never went back. **Decided by Q under that rule, open to change:** the two forfeited deposits count in the donation totals and are listed with the kind "Deposit not returned", so the reader can tell them from a donation someone chose to make.

**The source is db-sync (decided by Darlington, 2 December 2026):** "We will have dbsync so we can use for source." The backend already holds an optional read-only db-sync connection for voter history ([`ChainHistorySource`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/00917ca8196d19264ea471452508b333351a8bb9/backend/src/voter/chain-history-source.ts#L76-L116)).

**Naming a donor (decided by Darlington, 2 December 2026):** "User will need add prove they control the wallet." A donation is shown with its transaction and its paying address and with no name. A person or organisation can put a name to a donation only after proving they control a wallet that paid it, by signing with it; nothing is named from a guess, a label list or a claim alone. It is drawn in section 5.2 ([UI/UX 23](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/490)), on the wallet proof of [UI/UX 17](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/364).


### 5.2 Naming the donor of a donation (#490)

Design for [UI/UX 23](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/490). **Design only.** Penpot page `29 Naming a donor` (section 14.7). It is built on the signing of [spec 04](04-wallet-and-ownership.md) and the wallet proof of [spec 17, section 8](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/f83fd01962f9103b140e14d5dd34bb585d998c57/docs/specs/ui-ux/17-entities.md); it adds no second way to prove a wallet.

**In one sentence: a name beside a donation shows that, on the date shown, whoever answered held the stake key of an address that paid it, and chose to be named. It does not show why the donation was made, and it never replaces the address.**

#### 5.2.1 Decided by Darlington on 3 December 2026

Asked the ten questions below, he answered "yes" to the first, "364 is done now" to the second and "Yes to the rest".

| # | Decision |
| --- | --- |
| 1 | A donor is named only after proving control of a wallet that paid the donation |
| 2 | This design stands on the wallet proof of spec 17 (#364), which is drawn |
| 3 | No name is typed in. The name is a DRep profile the person has claimed, or an entity whose approved claim they manage |
| 4 | The key that counts is the stake key of a paying address. An address whose stake part is a script, or that has no stake part, cannot carry a name in this version, and the row says why |
| 5 | The name attaches to the paying wallet, not to the whole donation. A donation paid from three wallets shows three addresses, each named or not, and no share of the amount |
| 6 | One signature covers the donations the person ticks, each listed in the message they sign |
| 7 | The words follow spec 17: "Controls a wallet that paid this donation", the method and the date. "Verified" and "owner" are not used |
| 8 | A deposit that was not returned cannot carry a name |
| 9 | It starts in two places: "Is this yours?" on a donation, and "My donations" in the account menu. Signing in is never the proof; a fresh signature is always asked for |
| 10 | A name older than 12 months stays and reads "Last confirmed" with its date, as in spec 17. The donor can remove the name at any time |

#### 5.2.2 Where a name shows: the Donations card, Tables view

Boards `Treasury donations: …`. The card's table of [UI Build 12.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481) lists the donations behind the bars. With this design each row reads:

| Part | From 768 px (a three-column table; the card is 564 px wide at 1280 px) | Below 768 px |
| --- | --- | --- |
| Transaction | The transaction, shortened, as a link to the reader's explorer; under it the date and "Epoch n". For a deposit that was not returned, the governance action or pool it belonged to | First line, with the amount at the right |
| Paid from | One **donor line** for each wallet that paid, a hairline between them | Under the label "Paid from", full width |
| Amount | Whole ada, right-aligned | First line, right |

The paying addresses of a transaction are grouped by stake address: one donor line per stake address, showing the first address and "+ n more addresses of this wallet". The stored row already carries each address with its stake address ([`donationSql`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a3e00bd2937895fb3cdd2c2b59b9541af44601bd/backend/src/treasury/treasury-source.sql.ts#L32-51)).

**The donor line** (proposed library component, board `Donor line: variants`):

| Case | What it reads |
| --- | --- |
| Named | The address with copy. The name, as a link to the DRep profile or the entity profile. "Controls a wallet that paid this donation". "Entity profile · Signed message · Proved 19 November 2026" (or "DRep profile · …") |
| Named more than 12 months ago | The same, with the outline badge "Last confirmed `<date>`" above the name and no "Proved" date |
| No name | The address with copy. "No name" |
| No name, and the reader is signed in with this wallet | The badge "Paid from the wallet you are signed in with" and the link **Add your name** |
| Named, and the reader is signed in with this wallet | The named line and the link **Manage your name** |
| The stake part is a script | "No name" and "Held by a script, which cannot sign a message. It cannot carry a name yet." |
| No stake part | "No name" and "This address has no stake key. It cannot carry a name yet." |
| Deposit not returned | No address. The outline badge "Deposit not returned", the kind of deposit, and "Nobody chose to make this donation, so it cannot carry a name." |

Under the wallets of a donation that has at least one wallet with no name that could carry one: the link **Is this yours?** ("Is one of these yours?" when several wallets paid). Under the table, once: "A name is shown only when its holder has proved they control a wallet that paid the donation, and chose to add it. They can remove it at any time. The address is always shown."

The name is never the only thing on the line and is never told by colour: the address stands above it and the statement stands under it in words. The chart view of the card is unchanged.

#### 5.2.3 The flow

1. **Is this yours?** on a donation. Not signed in: `Name a donation: sign in first`, then the sign-in of spec 04.
2. Signed in with a wallet that did not pay it: `this wallet did not pay`, which shows the stake address signed in and the paying address, and offers **Sign out / switch wallet**. Nothing is changed.
3. Signed in with a paying wallet, but with no claimed DRep profile and no managed entity: `no name to add yet`, with the two ways to get one (claim a DRep profile, spec 04 section 8; find your entity, spec 17 section 7).
4. **Choose the name and the donations** (`choose the name and the donations`). The names the session may use, one chosen. The donations paid from this wallet, ticked or not; a donation paid with other wallets says "Your name shows beside your wallet only"; a donation that already shows a name is not ticked here and is changed in My donations. Then **What readers will see**, the exact donor line, and **Before you sign**: it is your choice; it is public, and anyone can follow the address to its other transactions; you can remove the name at any time and it leaves the page at once.
5. **The signed message** (`signed message`): the badge "Signature · no fee", the network, what readers will see, the message as the wallet will show it (section 5.2.4), "This challenge can be used once and expires in 10 minutes." Then `waiting for wallet`, then one of `named`, `cancelled in the wallet`, `failed, another address signed`, `challenge expired`, `could not save`. "My wallet cannot sign with the stake key" opens offline signing as in spec 17 section 8.2.
6. **Named.** The dialog shows the line as it now reads. Back on the card the donor sees **Manage your name** on their own line.
7. **My donations** (account menu, section 5.2.5): **Remove name** asks once (`Remove a name`) and takes the name off at once (`Remove a name: removed`). No signature is asked for to remove: the session is already signed in with that stake key, and removing only ever lessens what is public.

Every dialog that ends without a name says so ("Nothing was named", "Nothing was changed").

**A wallet that already carries a name** (`the wallet already carries a name`). Two people can hold the same key. Whoever controls the wallet decides its name, so a new proof may replace the name; the dialog shows the name in place and says the earlier one leaves at once. *Approved by Darlington on 3 December 2026 (section 15, item 17).*

#### 5.2.4 The challenge, as the wallet shows it

Plain text, one item a line, in English in every locale and compared byte for byte, as spec 17 section 8.3:

```
1694.io: control of a wallet that paid a treasury donation
Site: https://www.1694.io
Network: Cardano mainnet
Name: Kijani Labs (ent_7q4km2xd)
Donation: <transaction hash>           (one line for each donation ticked)
Stake address: stake1u…                (the whole address)
Nonce: 03b015cf01b7d1ba67e96d027b668c00   (128 bits, single use)
Issued: 2026-12-03T09:20:00Z
Expires: 2026-12-03T09:30:00Z
Sign this only on 1694.io.
```

For a DRep profile the name line is `Name: <the profile's name> (<DRep ID>)`. The server issues it to a signed-in session, only for a name that session may use and only for donations its stake address paid, and checks all of spec 17 requirement 5 with "paid this donation" in place of "is the action's return address". A sign-in signature is never a proof (requirement 6).

#### 5.2.5 My donations

Boards `My donations…` and `Account menu: My donations`. A row **My donations** in the account menu, shown only when the signed-in wallet paid at least one donation. The page lists the donations paid from the signed-in wallet, each as a card with its state in words: **Named** (Remove name), **Last confirmed `<date>`** (Prove again, Remove name), **No name** (Add your name). States: `none from this wallet` (says to sign in with the wallet that paid), `sign in first`. *Approved by Darlington on 3 December 2026 (section 15, item 19).*

#### 5.2.6 Each proof case, against what the server can check today

Read at `release/2.0.0` `a3e00bd2`, [`CardanoSignerService`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a3e00bd2937895fb3cdd2c2b59b9541af44601bd/backend/src/auth/cardano-signer.service.ts#L107-260). Not exercised against a running service.

| Case the design asks for | Can the service check it today | What the build adds |
| --- | --- | --- |
| A CIP-8 signature by the stake key of a key stake address: the key hashes to the stake credential, the protected header holds that address, the payload equals the issued bytes, the challenge is single-use and expires in 10 minutes | **Yes.** `verifyAndConsume()` does each of these (lines 164 to 260) | Nothing in the check itself |
| A challenge that names the donations and the name | **No.** `createChallenge()` issues one fixed payload, `purpose: 'Sign in to 1694.io'` (line 129), as JSON | A second kind of challenge with the text of section 5.2.4, bound to the session, the name and the donations. The same extension [UI Build 13.21](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/516) makes for entity wallet links; build it once |
| "This stake address paid this donation" | **Not in the signer; the data is stored.** `treasury_movements.paying_addresses` holds each paying address with its stake address | A lookup of the challenge's stake address in the donation's paying addresses, at issue and again at verification |
| A stake credential that is a script | **Refused, as designed.** `address()` rejects a reward address with no key hash (line 111) | Nothing: the design offers no proof for it |
| An address with no stake part | **Not applicable.** There is no stake address to sign with; the stored `stake_address` is null | Nothing: the design offers no proof for it |
| A signature by a payment key | **No.** The service accepts reward addresses only | Not asked for by the design |
| Offline signing of the same challenge | **Yes, for the check:** the uploaded signature goes through the same `verifyAndConsume()` | The download and upload steps, shared with spec 17 |
| Removing a name | **Yes:** the session already holds the stake address proved at sign-in ([`auth.service.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a3e00bd2937895fb3cdd2c2b59b9541af44601bd/backend/src/auth/auth.service.ts#L46-61)) | The endpoint |
| "Last confirmed" after 12 months | Needs no signer: the date of the proof is stored | The stored date and the rule |

So the design asks the signer for nothing it cannot verify; what is new is the challenge's text and the lookup of who paid.

**What a name does not prove, and one limit to weigh.** The proof is of the stake key. An address can be built with one person's payment key and another's stake key, so the holder of a stake key can name a donation paid from an address that carries their stake part although someone else spent the ada. This cannot be used to name someone against their will (a name always needs the named party's own signature), and for an ordinary wallet both keys are one person's. It is why the statement says "controls a wallet that paid" and not "donated". **Decided by Darlington on 3 December 2026** ("I think just stake key works for now"): the stake key alone is the proof in this version; no payment-key signature is asked for (section 15, item 23).

#### 5.2.7 States and coverage

Every state is drawn at 1280, 768 and 375 px in the light theme. The main states (the card named and paid from your wallet; choose, signed message, named, remove; My donations; the donor line sheet) are also drawn dark at the three widths.

| Asked for by the ticket | Board |
| --- | --- |
| Not connected | `Name a donation: sign in first`; `My donations: sign in first` |
| Wrong wallet | `Name a donation: this wallet did not pay`; after signing, `failed, another address signed` |
| Signature declined | `Name a donation: cancelled in the wallet` |
| Already named by someone else | `Name a donation: the wallet already carries a name` |
| Proof that no longer verifies | "Last confirmed" on the donor line and on My donations (Prove again); `challenge expired`; `could not save` |
| A script address cannot sign | `Name a donation: script address`, and the line on the card |
| Deposits not returned | The line on the card; no dialog, since nothing can be started from it |
| The donor removes their name | `Remove a name`, `Remove a name: removed` |

Not drawn: the other five languages (the challenge is English in every locale; the page around it needs the 6 locales in the build), 1536 px (the card keeps its column width there), loading and error of the card (they are the card's own, section 9), and the reviewer's side (there is none: no person reviews a donor's name, because the name is one that was already claimed or approved).

#### 5.2.8 Privacy

Naming is opt-in and reversible, and the dialog says so before the signature. Nothing is inferred: no label list, no ADA Handle, no guess from a profile's own addresses. Removing a name takes it off every page at once; the public pages keep no trace of it. The server keeps a private record of removed names for abuse handling, unseen by the public (approved by Darlington on 3 December 2026; section 15, item 20). If a DRep profile is unclaimed or an entity's claim is withdrawn or revoked, every donor name that came from it leaves with it.

## 6. DReps tab (`/analytics/dreps`)

The five figures of the directory ([spec 05, section 3.1](05-drep-discovery.md#31-governance-figures)), each across epochs, **with the same definitions so the two pages agree**. Key figures: Active / registered DReps, Voting power, Held by the largest 10 DReps, DRep turnout: the directory's values for the last epoch of the period.

| # | Card | Kind | What it shows | Source | Served today | On record from |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Voting power | Stacked bands, full width | Delegated to DReps, always abstain, always no confidence at the start of each epoch | Local [`drep_epoch_stake`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/46ce5d92e/backend/src/migrations/1778300000000-AddDrepEpochStakeTable.ts) and the newer `governance_stake_epochs` snapshots | Current epoch only | The first epoch the table holds **(check: builder)**; the chain has it from epoch 508 |
| 2 | Active and registered DReps | Two lines | Both counts at the start of each epoch | Registered: Koios `drep_epoch_summary.dreps`. Active per epoch is not stored anywhere today | Current counts only | Epoch 508 |
| 3 | Voting power concentration | Four lines, 0 to 100% | The share of the voting power delegated to DReps held by the largest 10, 25, 50 and 100. The two automatic options are left out. **Derived** | Computed from card 1's table | Current epoch only (`ceb622fe9`) | As card 1 |
| 4 | Addresses delegating to DReps | Line | Distinct stake addresses delegating to a DRep at the start of each epoch | Local `drep_delegators` is the present state only. **The history is new data** | Current count only | The epoch the history starts being kept; earlier epochs show "Not on record before epoch N" in the chart |
| 5 | DRep turnout per governance action | One mark per closed action at its closing epoch, 0 to 100%, and a line for the average of the last 6 epochs | The share of active DRep voting power that voted. **Derived** | Local `proposal_votes.voting_power_lovelace` against active voting power | The 6-epoch average only (`ceb622fe9`) | Epoch 508 |

## 7. Governance actions, Voting bodies and Delegation tabs

Designed in [#489](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489). The three tabs stand on the frame of section 3, the chart card of section 3.3, the chart rules of section 4 and the states of section 9, all unchanged. Section 7.4 lists the five places where these tabs ask more of those parts than Treasury and DReps did, and why. The seven types of action are always listed in the order of the type badges in [spec 14, section 4.2](14-governance-actions.md): Treasury withdrawal, Parameter change, Hard fork, Committee update, New constitution, No confidence, Info action.

### 7.1 Governance actions tab (`/analytics/governance-actions`)

Key figures: **Submitted in the period** (and the count since governance began), **In voting now** (and how many of them are treasury withdrawals), **Enacted in the period** (of the number whose voting closed), **Median time to enactment** (in epochs, with the days and the number of actions).

| # | Card | Kind | What it shows | Source | On record from |
| --- | --- | --- | --- | --- | --- |
| 1 | Actions submitted, by type | Bars, **one row per type** on one epoch axis, full width | For each of the seven types: its count in the period beside its name, and a bar per epoch. Every row has the same scale. A type with none keeps its row and reads 0 | Local `proposals` by submission epoch ([UI Build 12.10](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/485)) | Epoch 507 |
| 2 | Outcomes by type | One stacked bar and one line of figures per type | The actions **submitted in the period**, as they stood at the last epoch: enacted, expired, dropped, live. The figures are written under each bar ("31 enacted · 32 expired · 4 live"), so the bar is decoration. A type with none reads "None submitted" | The same, with the status of [UI Build 11.1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/412) | Epoch 507 |
| 3 | Time to ratification and enactment | One mark per enacted action at the epoch it was ratified, and a line at the median of the period. Under the chart, a row per type: the number enacted and "Median 7 epochs to ratification, 8 to enactment" | Epochs from submission to ratification. An info action reads "Cannot be enacted"; a type with none enacted reads "None enacted in the period" | The same | Epoch 507 |
| 4 | Governance actions in voting | Line from zero, filled | The number in voting at the end of each epoch | The same | Epoch 507 |
| 5 | Deposits locked | Line from zero, filled | Ada held in governance action deposits at the end of each epoch | db-sync `ada_pots`, the pot stored by [UI Build 12.1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/476) | Epoch 507 |

Definitions: Epoch, Governance action, Submitted, Ratified and enacted, Expired, Dropped, Live, Deposit.

Rules that are particular to this tab:

- **Seven types are told apart by position, not by colour.** The library has five series marks (section 4.2), so seven types cannot share one plot. Each type has its own labelled row and every row is drawn in the first series colour. No chart on the three tabs puts more than five series in one plot.
- **"Live" is in voting, or ratified and waiting to be enacted.** It is the fourth outcome beside enacted, expired and dropped.
- **An info action cannot be enacted**, so every info action ends as expired. The sentence under Outcomes says so, and its row under Time reads "Cannot be enacted".
- **Outcomes covers the actions submitted in the period**, so that it obeys the period like every other card. The count since governance began is in the first key figure.
- **Enactment is not a second series.** Every action enacted so far was enacted one epoch after it was ratified (finding 7), so the chart plots the time to ratification and the sentence and the rows give the time to enactment.

### 7.2 Voting bodies tab (`/analytics/voting-bodies`)

Key figures: **Governance actions closed** (voting ended in the period), **DRep turnout**, **Stake pool turnout**, **Committee turnout**, each the average over the closed actions that body could vote on, with their number.

| # | Card | Kind | What it shows | Source | On record from |
| --- | --- | --- | --- | --- | --- |
| 1 | How each body voted, by type | A grid from 1024 px: a row per type, a column per voting body. Below 1024 px a block per type, its bodies side by side at 768 px and one under the other at 375 px. Full width | For each body that votes on the type: "Yes 53.8% · No 23.3% · Abstain 22.9%", a decorative bar, and "Turnout 83.1%". **Derived** | `voter_role` and voting power on local `proposal_votes`; which bodies vote from the tally function of [UI Build 8.2](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/320) ([UI Build 12.11](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/486)) | Epoch 507 |
| 2 | Share of each body that took part | Three small charts of marks, one per body, each from 0 to 100%, with a line at the average of the period. Full width | One mark per closed action at the epoch its voting closed: the share of the body that voted. **Derived** | The same | Epoch 507 |
| 3 | Committee seats against the minimum | A figure ("7 members", "minimum 7"), a bar with the minimum marked, the sentence "A decision of the committee needs 2 of every 3 seated members to vote Yes.", and a stepped line of seated members against the minimum | Seated members at the start of each epoch | Local `committee_epoch_states` | Epoch 507 |
| 4 | When committee terms end | A list, the same in both views | Each seated member: name, shortened cold credential, the epoch and date the term ends, and the epochs left. Soonest first | Local `committee_epoch_members` | Epoch 507 |

Definitions: Epoch, Voting body, Closed action, Share of the votes cast, Turnout, Minimum size, Term.

Rules that are particular to this tab:

- **Cards 1 and 2 both take the full width**; section 3 gives the full width to the first card only. The grid needs it from 1024 px, and three charts on one epoch axis read best at full width.
- **All types at once; no type selector.** The point of the tab is the comparison across types and bodies, which a selector would hide, and a selector would add a third thing to the address. Seven rows of three cells fit one card. If a later version adds a per-type history it can take `?type=`; nothing here needs it.
- **A body that does not vote on a type is named in words and has no bar and no figure**: "Stake pools do not vote on this type.", "The Constitutional Committee does not vote on this type." It is never drawn as zero ([spec 07, section 7.2](07-activity-and-governance.md)). On a parameter change stake pools vote only when a security parameter is touched: the cell then reads "Turnout 51.9% · voted on 2 of 6", and when none of the period's actions touched one, "Stake pools vote only when a security parameter is touched; none was."
- **A type with no closed action in the period** has its row and the sentence "No action of this type closed in the period."
- **Shares are of the votes cast, and this differs from the tally on an action's page.** There a vote not cast counts as No, because that is how the ledger ratifies ([spec 07, section 7.2](07-activity-and-governance.md)). Here the question is how the body voted when it voted, so a vote not cast is in turnout and nowhere else. The definition "Share of the votes cast" says this in the page. DReps and stake pools are measured by voting power, the committee by seated members; the card says which under each body's name.
- **An average is the average of the actions**, not a total of voting power over all of them: each closed action counts once.
- **Turnout** is the share of the body that voted on an action: active DRep voting power, stake pool voting power, or seated committee members.
- **Yes, No and Abstain** are the first, second and fourth series (circle, square, triangle); the figures are written before each bar.

### 7.3 Delegation tab (`/analytics/delegation`)

Key figures: **Staked ada with a governance delegation** (a share, with the two amounts), **Delegators** (and the change over the period), **Changed DRep in the period** (and the ada that moved with them), **Delegations under ₳ 500** (their share of delegators, and of the ada delegated to DReps).

| # | Card | Kind | What it shows | Source | On record from |
| --- | --- | --- | --- | --- | --- |
| 1 | Ada with a governance delegation | Stacked bands, full width | Staked ada at the start of each epoch in three parts: delegated to a DRep, on an automatic option, with no governance delegation | db-sync `epoch_stake` and the snapshots of [UI Build 12.3](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/478) ([UI Build 12.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/487)) | Epoch 508 |
| 2 | Delegations and changes of DRep | Two bar charts, By number of addresses and By ada, each stacked: first delegations, changes of DRep, delegations removed | Per epoch | Local `drep_timeline_event` | Epoch 508 |
| 3 | Delegations by size | A row per band with two figures and two bars: the band's share of delegators and its share of the ada delegated to DReps, at the last epoch | The five bands below | The delegator history of UI Build 12.3 | The epoch that history starts |
| 4 | Delegators | Line | Distinct stake addresses delegating to a DRep at the start of each epoch | The same series as card 4 of the DReps tab | The epoch that history starts |
| 5 | Delegators by size of delegation | Stacked bands, five series | The number of delegators in each band at the start of each epoch | The same | The epoch that history starts |

**The size bands.** Under ₳ 500 · ₳ 500 to ₳ 10K · ₳ 10K to ₳ 100K · ₳ 100K to ₳ 1M · ₳ 1M and more. Each band includes its lower edge and stops short of its upper edge. The first edge is the one Pulse groups by ([#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273)); the others are powers of ten, which need no explaining; five bands is the number of series marks, so the bands can share one plot.

Definitions: Epoch, Governance delegation, Automatic option, Staked ada, Delegator, First delegation, change and removal, Size bands.

Rules that are particular to this tab:

- **Three parts, not two.** Ada on always abstain or always no confidence has a governance delegation but no DRep votes with it; at epoch 671 it is nearly twice the ada delegated to DReps (finding 9). Drawn as one part "with" it would hide that.
- **A change of DRep is counted once**, not as a removal and a first delegation.
- **The delegator series is the DReps tab's**, served once; before the epoch its history starts the charts show "Not on record before epoch N".

### 7.4 What these tabs ask of the frame that Treasury and DReps did not

No chart kind, colour, text style or library part is new. Five things are used in a way the first two tabs did not need:

| # | What | Where | Why |
| --- | --- | --- | --- |
| 1 | **A card of rows on one epoch axis**: bars of the bars kind, one row per series, a shared axis under the last row, the same scale in every row | Actions submitted, by type | Seven series against five marks (7.1). On a phone each bar is six epochs, as section 4.5 |
| 2 | **Figures above a chart or rows under it, inside one card** | Committee seats against the minimum; Time to ratification and enactment | The figure and the series, or the chart and its per-type medians, are one answer; two cards would split it |
| 3 | **A table whose rows are not epochs**, and **a table too wide for its card** | Outcomes by type, How each body voted, Delegations by size; Share of each body that took part lists actions | In the table view such a card is a real table of its own rows (type, body, band, action). Where the columns do not fit the card at any width, the table becomes one block per row, as section 4.4 does on a phone. No column heading is cut short |
| 4 | **On a phone the scale of grouped bars is the scale of the bars drawn**, six epochs each | Delegations and changes of DRep | The first two tabs were drawn with the scale of single epochs; it is now the rule for every bar chart (section 4.5) and the Treasury phone boards are redrawn (finding 12) |
| 5 | **The "Last update" label stands above a short chart**, not inside it | The three small charts of Share of each body that took part, stale state | Inside a chart 100 px tall the label lay on the average line |

**Reading a value** (section 4.3) works as on the first two tabs and is not drawn again. On Actions submitted, by type the reading line crosses all seven rows and the panel lists the types with a count above zero in that epoch; on the three small charts of turnout the panel names the actions that closed in that epoch with each body's turnout.

**Legends.** A card whose bars are explained by figures written beside them (Outcomes by type, How each body voted, Delegations by size) still carries a legend in the chart view, and none in the table view.

## 8. Findings from reading the data

1. **Koios `totals` does not carry donations or withdrawals.** The ticket expected `treasury_donation` and `treasury_withdrawal` in the same row as the pots. Both are null for every epoch (2 December 2026). Withdrawals come from the local proposals tables (cards 3 to 5). **Closed 2 December 2026:** donations are read from db-sync (section 5.1).
2. **The treasury can rise by more than its epoch income.** In two epochs of the last year it rose by about ₳ 20M more than the usual income. The pots do not say why; the ledger allows only the five ways in of section 5.1, so such a rise is a donation in a transaction or a forfeited deposit, and db-sync will say which. Not verified: there was no db-sync to read on 2 December 2026. The boards split the income for the drawing and are marked Sample data.
3. **"From fees" is small.** At a growth rate of 0.2 the fees part is about ₳ 8K an epoch against about ₳ 3.6M from the reserves, so its bar is a hairline. It is kept because it is true and the table shows the figure; the sentence under the chart says "nearly all of it from the reserves".
4. **The amount per withdrawal action is held** in `proposal_withdrawals.amount_lovelace`, which closes the ticket's "(check: builder, where the amount is held)".
5. **The current treasury balance already reads Koios** (`KOIOS_TREASURY_URL`), which is the choice [#261](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/261) left open. The history can read the same source.
6. **No motion of no confidence has been submitted on mainnet** (166 actions to 2 December 2026: 111 treasury withdrawals, 36 info actions, 9 parameter changes, 4 committee updates, 4 new constitutions, 2 hard forks). The tabs therefore draw a type with no actions as a matter of course: a row that reads 0, "None submitted", "No action of this type closed in the period".
7. **Every action enacted so far (81) was enacted exactly one epoch after it was ratified.** Time to enactment is time to ratification plus one, so the chart plots one and states the other (section 7.1). If the ledger ever delays an enactment the sentence must be generated from the data, not fixed.
8. **Deposits locked are not 100,000 ada times the number in voting.** At the end of epoch 671 the pot held ₳ 500,000 with four actions in voting: a deposit stays locked until the epoch after its action ends. The two charts have the same shape and are not the same series; [UI Build 12.10](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/485) is right to take deposits from the pot and not from the count.
9. **The voting power on the two automatic options is in Koios per epoch** (`drep_voting_power_history` for `drep_always_abstain` and `drep_always_no_confidence`): ₳ 10.52B and ₳ 0.13B at epoch 671, against ₳ 5.45B delegated to DReps. The DReps tab's Voting power card (section 6, card 1) was drawn in #272 with a sample split of about ₳ 4.2B on always abstain. **Redrawn on the real series** on Darlington's approval of 2 December 2026 (section 14.6); the card no longer carries a Sample data badge, and it agrees with the first card of the Delegation tab.
10. **Voting power is not a part of staked ada.** A stake address can delegate its vote without delegating to a pool, and voting power counts rewards. "No governance delegation" must be counted address by address; on the boards it is staked ada less the delegated total, which is close and not exact. [UI Build 12.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/487) needs this said.
11. **Stake pool turnout is low and uneven**: an average of 18.8% over the 20 actions pools could vote on in the period, from 0.1% to 60.2%, and 7.5% on info actions, against 81.5% for DReps and 87.7% for the committee. One chart of three series on one scale would bury it; three small charts keep each body readable (section 7.2).
12. **A defect on the #272 phone boards, found here.** On `Treasury — 375` the "In" chart of Money in and out set its scale from single epochs while each bar is six epochs, so the two donation bars rose out of the chart. **Fixed** on Darlington's approval of 2 December 2026: the rule of section 4.5 now holds for every bar chart, and the Treasury phone boards are redrawn (section 14.6).

## 9. States

Each state is drawn at 375, 768 and 1280 px in light and dark; for the three tabs of [#489](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489) the five states they have boards for (default, tables, loading, stale, one source down) are also drawn at 1536 px. They agree with the Governance Outlook ([spec 03, section 5](03-design-system-and-shell.md#5-home)): the same source badge, the same stale badge and rule, the same "Try again".

| State | Board family | What changes |
| --- | --- | --- |
| Default | `Treasury`, `DReps` | — |
| Tables | `Treasury: as tables`, `DReps: as tables` | Section 4.4 |
| Loading | `Treasury: loading` | Header, title, tabs and controls are real. Key figures and each chart are placeholders of their final size; each card keeps its title and unit and says "Loading Treasury balance…" for assistive technology. No spinner |
| Could not load | `Treasury: could not load` | No source line and no controls. One panel: "We could not load Analytics", "The data source did not respond. Nothing is wrong with the chain itself.", Try again |
| Stale | `Treasury: stale data` | The "Data may be stale" badge, the sentence "These figures were last updated 16 days ago, in epoch 668. Every chart stops at that epoch; nothing after it is estimated.", the epoch, and Check again. **Every chart ends at the last update**, with a marked line "Last update: epoch 668" and a tinted area after it. Key figures and sentences speak of epoch 668. When it shows: the directory's rule, more than 24 hours since the last successful update or two or more epochs behind ([spec 05, section 7.1](05-drep-discovery.md)) |
| One source down | `Treasury: one source down` | A warning above the controls names the source that failed. Each chart that depends on it shows a panel in place of the chart: "This chart could not be loaded", the source by name, Try again. Its key figures read "—" and "Could not be loaded". Charts on other sources are complete. A figure is never shown as zero because its source failed |
| A period before the data begins | `DReps: a period before the data begins` | Each card says "No data for these epochs", from which epoch the series is on record, and offers "Show from epoch 508". Where only part of the period is before the record, the chart draws that part as a sunken area labelled "Not on record before epoch 640" (card 4 of the DReps tab in the default boards) |
| Period menu, choosing epochs, epochs not valid | `Treasury: period menu open`, `: choosing epochs`, `: epochs not valid` | Section 3.1 |
| Reading a value | `Treasury: reading a value`, `DReps: reading a value` | Section 4.3 |
| A definition open | `Treasury: a definition open` | Section 3.3 |
| Period dropped from the address | `Treasury: period dropped from the address` | Section 2 |
| Two tabs built | `Treasury: two tabs built` | Section 2 |
| Section select open | `Treasury: section select open` (375 px only) | Section 3 |

The Governance actions, Voting bodies and Delegation tabs take every state above from the frame. Five are drawn for each of them, with these board families:

| State | Board families | What is particular |
| --- | --- | --- |
| Default | `Governance actions`, `Voting bodies`, `Delegation` | Section 7 |
| Tables | `…: as tables` | Section 7.4, row 3 |
| Loading | `…: loading` | As Treasury |
| Stale | `…: stale data` | Every chart, row of bars and figure stops at epoch 668. Outcomes and the committee's terms are stated as they stood at that epoch |
| One source down | `…: one source down` | Governance actions: the deposit figures per epoch, so Deposits locked shows the panel and nothing else changes. Voting bodies: stake pool voting power per epoch, so both charts that use it show the panel and Stake pool turnout reads "—"; the committee's two cards are complete. Delegation: staked ada per epoch (db-sync), so Ada with a governance delegation shows the panel and its key figure reads "—" |

Not drawn for these three tabs, because the frame's boards already show them and nothing in them depends on the tab: could not load, the period menu and its two states, a definition open, period dropped from the address, section select open, and reading a value (described in section 7.4). A period before the data begins is the DReps board's state with the tab's own first epoch.

Not applicable, with the reason: **empty** in the sense of "no records at all" (the treasury series exist on every network from its first epoch; the nearest case is the period before the data, above); **permission variants** (the page is the same for a visitor, a connected holder and a DRep); **success** (nothing is submitted).

## 10. Widths

| Width | Layout |
| --- | --- |
| 375 px | One column. Section select for the tabs. Period, its caption and the switch stacked. Key figures two by two. Charts 200 px tall; bars grouped by six epochs; three epoch labels |
| 768 px | One column of charts at full width, 240 px tall (the first 280 px). The tab row fits. Key figures two by two |
| 1280 px | Controls on one row. Key figures four across. The first chart full width, the rest two to a row, cards in a row of equal height |

### 10.1 At 1536 px

The 1280 px layout is not stretched. **The extra width is a side column** of 320 px at the right, beside the key figures and the charts: "On this tab", the charts of the tab as links that move focus to each card, and "About these figures", which says what Derived and Curated mean. The charts keep two to a row in the remaining 1,096 px, so a half-width chart is 536 px wide against 588 px at 1280 px and no chart is drawn wider than at 1280 px except the first. The side column follows the charts in the document, so reading order is the charts first. Definitions stand in three columns; no line of running text is longer than at 1280 px. Drawn: `Treasury — 1536` and `DReps — 1536`, light and dark, and for Governance actions, Voting bodies and Delegation every one of their five states. The other states and the languages take the same layout. In the side column a chart's title is a link of one line; the titles of section 7 are written to fit it.

## 11. Themes, languages and accessibility

- **Themes.** Every board is drawn in light and dark from the same roles; no chart colour is set by hand.
- **Languages.** The default state of all five tabs is drawn in German, Swahili, Vietnamese, Japanese and Simplified Chinese at 1280 and 375 px in light, and, for Treasury and DReps, in Japanese at 1280 px in dark ([brief, section 7](01-redesign-brief.md#7-coverage-matrix)). Interface strings come from `frontend/messages/<locale>.json`. **The translations on the boards are unreviewed drafts** and go to the community reviewers with the other drafts. Epoch numbers, ada amounts and source names are not translated; dates follow the locale.
- **Sentences are built from whole messages with placeholders**, never from fragments, because word order differs: the Japanese sentence for the Net Change Limit puts its two epoch counts in the other order.
- **Accessibility expectations** (intended, not tested): the tab row is a `nav` of links; the chart is one tab stop with arrow-key reading (4.3); the sentence under each chart is its text alternative and is not hidden; the table view is reachable from the keyboard and is a real table; no information is in colour alone (4.2); text and marks meet 4.5:1 and 3:1 on their surfaces in both themes; every target is at least 44 px; nothing moves on its own, and the reading line follows the pointer without animation.

## 12. Library

**Implementation record, 4 December 2026:** [#488's library additions](488-analytics-library-contract.md) now exist as 26 native variants in the optimized shared library and main-file page 11 mirror, with ten series colour styles in each file. All 125 currently detached desktop/wide page-27 headers and 15,733 series fill/stroke references were relinked without changed paint; the 665 translucent band/area fills among them must be unbound again, because colour sync would make them solid. Six before/after native board renders are pixel-identical. Full-file native validation remains blocked; [Draft MR !855](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/855) records the existing findings and evidence. The following table is the original design proposal and its rationale, not a claim that the additions are still missing.

Built from the shared library on Penpot page `11 Library`: Header, Footer, Breadcrumbs, Badge, Select button, Button, Link, Alert, Field, Menu, State panel, and the text and colour styles. No colour or text style is new.

Proposed additions to the library, drawn on this page as plain shapes and **not added to page 11 by this ticket**:

| Addition | Why |
| --- | --- |
| **Header, Analytics current** (light and dark, desktop and wide) | No page before this one had Analytics as the current item, so the library has no such variant. The 50 headers at 1024 px and wider on this page are plain copies of it |
| **Chart card** | Title, information button, unit line, badges, chart or table, legend, sentence, source line (section 3.3) |
| **Series marks** | The five shapes of section 4.2, 10 px |
| **View switch** | The two-part Charts or Tables control (section 3.2) |
| **Badge, outlined** kinds Derived and Curated | The outlined badge of spec 15 with two more labels |
| **Colour roles `data-1` to `data-5`** | Aliases of `action-primary`, `accent-text`, `status-info`, `text-secondary`, `status-success`, so that a chart does not borrow a status colour by name. No new value. **Decided by Darlington, 2 December 2026** ("lets go with your recommendation"): the five are named. They are added to the token file and its generated CSS in the build, and to the Penpot library, by the tickets of section 13 |

## 13. Tickets filed

Filed on 2 December 2026 in To Do, at Darlington's instruction. The thirteen build tickets stand on the board after [UI Build 11.15](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/426) in the order below, which is the order to complete them in; the two design tickets stand after UI/UX 11 and after UI/UX 17. Blocking is written in each ticket; the tracker records the links as related.

| # | Ticket | Related in this set |
| --- | --- | --- |
| 1 | [[UI Build 12.1] Store the treasury by epoch from db-sync: the pots, the income, donations with their paying addresses, and deposits not returned](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/476) | [UI Build 12.2](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/477), [UI/UX 23](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/490) |
| 2 | [[UI Build 12.2] Add the Treasury analytics API: every series of the tab for a period of epochs, withdrawals requested, enacted and expired, the Net Change Limit and withdrawals by group](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/477) | [UI Build 12.1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/476), [UI Build 12.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481) |
| 3 | [[UI Build 12.3] Keep the five DRep figures by epoch and serve them for a period: voting power in three parts, active and registered DReps, concentration, delegating addresses, turnout per action](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/478) | [UI Build 12.7](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/482) |
| 4 | [[UI Build 12.4] Build the Analytics frame in place of the placeholder: one route per tab, the tab row, the period, Charts or Tables, and the page states](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/479) | [UI Build 12.5](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/480), [UI Build 12.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481), [UI Build 12.7](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/482) |
| 5 | [[UI Build 12.5] Build the chart card and its charts: line, stacked bands, bars and marks, the table of a chart, reading a value by pointer and keyboard, and the five series colours](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/480) | [UI Build 12.4](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/479), [UI Build 12.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481), [UI Build 12.7](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/482) |
| 6 | [[UI Build 12.6] Build the Treasury tab: balance, money in and out, withdrawals, the Net Change Limit, donations, reserves, deposits and withdrawals by group](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481) | [UI Build 12.2](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/477), [UI Build 12.4](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/479), [UI Build 12.5](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/480) |
| 7 | [[UI Build 12.7] Build the DReps tab: voting power, active and registered DReps, concentration, delegating addresses and turnout per governance action](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/482) | [UI Build 12.3](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/478), [UI Build 12.4](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/479), [UI Build 12.5](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/480) |
| 8 | [[UI Build 12.8] Translate the Analytics strings and run the community review](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/483) | [UI Build 12.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481), [UI Build 12.7](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/482) |
| 9 | [[UI Build 12.9] Verify Analytics on Preview and a mainnet build: one epoch by hand against db-sync, narrow widths, zoom, keyboard and a screen reader](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/484) | [UI Build 12.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481), [UI Build 12.7](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/482), [UI Build 12.8](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/483) |
| 10 | [[UI Build 12.10] Add the governance action totals and series for Analytics: submitted per epoch by type, outcomes, the number live, time to ratify and enact, deposits locked](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/485) | [UI/UX 22](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489) |
| 11 | [[UI Build 12.11] Add the voting bodies series for Analytics: how DReps, the committee and stake pools voted by action type, their turnout, and committee seats and terms](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/486) | [UI/UX 22](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489) |
| 12 | [[UI Build 12.12] Add the delegation series for Analytics: ada with and without a governance delegation, delegations and changes of DRep per epoch, delegators, and delegations by size](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/487) | [UI/UX 22](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489), [UI Build 12.3](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/478) |
| 13 | [[UI Build 12.13] Add the Analytics parts to the Penpot library: the header with Analytics current, the chart card, the series marks, the view switch, the outlined badges and the five series colours](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/488) | – |
| 14 | [UI/UX 22: Design the Governance actions, Voting bodies and Delegation tabs of Analytics](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/489) | [UI Build 12.10](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/485), [UI Build 12.11](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/486), [UI Build 12.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/487) |
| 16 | [[UI Build 12.14] Build the Governance actions tab: actions submitted by type, outcomes, time to ratification and enactment, the number in voting and deposits locked](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/491) | [UI Build 12.10](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/485), [UI Build 12.4](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/479), [UI Build 12.5](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/480) |
| 17 | [[UI Build 12.15] Build the Voting bodies tab: how DReps, stake pools and the committee voted by type of action, the share of each body that took part, committee seats and terms](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/492) | [UI Build 12.11](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/486), [UI Build 12.4](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/479), [UI Build 12.5](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/480), [UI Build 12.14](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/491) |
| 18 | [[UI Build 12.16] Build the Delegation tab: ada with a governance delegation, delegations and changes of DRep, delegators, and delegations by size](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/493) | [UI Build 12.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/487), [UI Build 12.4](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/479), [UI Build 12.5](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/480), [UI Build 12.14](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/491) |
| 15 | [UI/UX 23: Design naming the donor of a treasury donation, after they prove they control the wallet that paid it](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/490) | [UI Build 12.1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/476), [UI Build 12.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481) |

### 13.1 Filed for #489

Filed on 2 December 2026 in To Do, on Darlington's approval of the three tabs: rows 16 to 18 above. **The order to complete the Analytics tickets in, which is their order on the board**: UI Build 12.2 to 12.7, then the three data tickets 12.10, 12.11 and 12.12, then the three tabs 12.14, 12.15 and 12.16, then 12.8 (translation) and 12.9 (verification), which now cover five tabs and were moved after them, then 12.13. UI Build 12.14 comes before the other two tabs because it adds to the chart card what all three use (section 7.4, rows 1 to 3).

Changed in existing tickets the same day:

| Ticket | Change |
| --- | --- |
| [UI Build 12.10](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/485) | Outcomes are of the actions **submitted in the period**, as they stood at its last epoch. Time taken is served per enacted action with its ratification epoch, and the median per type over the actions enacted in the period. The key figures. Finding 8: the deposit pot is not the count in voting times the deposit |
| [UI Build 12.11](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/486) | Per type and body: the **average over the closed actions** of the share of votes cast that were Yes, No and Abstain, the average turnout, the number of actions the body voted on and the number closed. Turnout per closed action with its ID. The committee's members with name, cold credential and term end, the minimum size and the threshold |
| [UI Build 12.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/487) | **Three parts**, not two, the third counted address by address (finding 10). The five size bands of section 7.3 replace the four placeholders. Delegators per band per epoch, and each band's share of the ada delegated to DReps |
| [UI Build 12.8](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/483), [UI Build 12.9](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/484) | Cover the three new tabs too; blocked by them |
| [UI Build 12.5](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/480) | A note: the phone scale rule of section 4.5 |

### 13.2 Filed for #490

Filed on 3 December 2026 in To Do, on Darlington's instruction ("go and file them in completion order"). Naming a donor needs the entity record, the claims API and the wallet-link challenge of the Entities set, so on the board the nine tickets stand after [UI Build 13.23](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/518) and before [UI Build 13.24](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/519), in the order below, which is the order to complete them in. Blocking is written in each ticket; the tracker records the links as related.

| # | Ticket | Blocked by |
| --- | --- | --- |
| [UI Build 12.17](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/538) | Store a donor's name: one name for each paying wallet of a donation, where it comes from, when it was proved and when it was removed | 12.1, 13.1 |
| [UI Build 12.18](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/539) | Add the donor-naming API: the challenge, the check that the stake address paid, name, replace, remove, and "my donations" | 12.17, 13.21, 13.13 |
| [UI Build 12.19](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/540) | Return donor lines in the Treasury analytics API | 12.17 |
| [UI Build 12.20](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/541) | Build the donor line and the rows of the Donations table | 12.6, 12.19 |
| [UI Build 12.21](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/542) | Build naming a donation: the dialogs and their seventeen states | 12.18, 12.20, 13.23 |
| [UI Build 12.22](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/543) | Build My donations and its row in the account menu | 12.18, 12.21 |
| [UI Build 12.23](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/544) | Add the Donor line to the Penpot library and the naming journey to the prototype page | — |
| [UI Build 12.24](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/545) | Translate the donor naming strings and run the community review | 12.21, 12.22 |
| [UI Build 12.25](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/546) | Verify donor naming on Preview | 12.21, 12.22, 12.24 |

The proposal was seven tickets and an amendment to [UI Build 12.8](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/483) and [UI Build 12.9](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/484). Translation and verification are two tickets of their own instead (12.24, 12.25), so that 12.8 and 12.9 do not wait for the Entities work; 12.8 and 12.9 are unchanged.

## 14. Penpot source, coverage and checks

### 14.1 Where it is

| | |
| --- | --- |
| Page | `27 Analytics`, added by an add-only write (one new page; no existing page, component or style changed). Boards are named `Tab: state — width — theme — language` |
| Main boards | [`Treasury — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=07d5a791-a537-5f7d-ae68-b38ef48233ee) · [`DReps — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=7856f41a-6689-5f26-8db8-cadcbbde362c) · [`Treasury — 375 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=42568515-2424-53a2-8d8c-52450c95a35e) · [`Treasury — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=238dfe7e-3fb4-5d23-9b1d-b00e63eb75d3) · [`Treasury: as tables — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=c7a3ce6b-24e6-5f28-9125-d518948e8741) · [`Treasury: stale data — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=f03b2da3-721a-5a70-b869-05cd61b7ef76) · [`Treasury: one source down — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=8603b52f-8268-57c1-8582-dd739b36dc4f) · [`Treasury: reading a value — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=dd373c8a-6ab8-5cec-9913-9f9151f9ae6e) |
| Prototype | Page `12 Prototype`: the placeholder board `Analytics (to build)` kept its id, place and layer position and is now [`Analytics`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=6777a122-d2ec-582c-86e2-35ba65969e18&board-id=bbcde814-1698-577c-9e26-525ccab154cc), the Treasury tab at 1280 px, light. The 65 links that led to the placeholder (View analytics on Home, Analytics in every header and footer of the prototype) open it unchanged. One board was added at the right end of the page, [`Analytics: DReps`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=6777a122-d2ec-582c-86e2-35ba65969e18&board-id=f66b2e28-ec85-5410-9502-fea350ee12a5); the two are linked by their tab rows, and both keep the placeholder's eight header links |
| Generator and reports | [1694-272-analytics-generator-and-reports.tgz](https://qm.2lovelaces.io/files?file=266475928026483c8ac417dcdb682011) (the page module, the Koios read, the draft translations, the writers, the reports) |
| Renders | [1694-272-native-renders-r3130.tgz](https://qm.2lovelaces.io/files?file=02d59fda552a4194bba3e3af1bf5c8f6): Penpot's own render of all 130 boards and the two prototype boards, with the measurements |

### 14.2 Coverage

| Family | 375 | 768 | 1280 | 1536 | Themes | Languages |
| --- | :-: | :-: | :-: | :-: | --- | --- |
| Treasury, DReps (default) | ✓ | ✓ | ✓ | ✓ | light, dark | de, sw, vi, ja, zh at 1280 and 375, light; ja at 1280, dark |
| As tables (both tabs) | ✓ | ✓ | ✓ | – | light, dark | en |
| Reading a value (both tabs) | ✓ | ✓ | ✓ | – | light, dark | en |
| Loading · could not load · stale · one source down · period menu · choosing epochs · epochs not valid · a definition open · period dropped · two tabs built (Treasury) | ✓ | ✓ | ✓ | – | light, dark | en |
| A period before the data begins (DReps) | ✓ | ✓ | ✓ | – | light, dark | en |
| Section select open (Treasury) | ✓ | – | – | – | light, dark | en |

130 boards. Not drawn: the three other tabs; states at 1536 px (they take the 1280 px state in the 1536 px layout, section 10.1); 320 px and 200% zoom (expected behaviour: the 375 px layout reflows; nothing has a fixed width above 311 px).

### 14.3 Checks, each with its result

| Layer | Check | Method | Result |
| --- | --- | --- | --- |
| Structural | The page as written equals the build | Read-back of page 27 at revision 3129, object by object (type, name, parent, box, fills, component, text) | **pass**: 51,272 of 51,272, none missing, none extra, board order as built |
| Structural | Nothing else changed | Pointer of every other page before and after; component index, colour and text-style counts | **pass**: no other page changed by the page 27 write; library unchanged |
| Structural | Prototype replacement | Read-back of page 12 at revision 3130 | **pass**: placeholder id, place and layer index kept; 65 links in before, 67 now (the two new ones are the DReps board's tab and header); 0 other objects changed; 0 links to a missing board |
| Structural | Library use | Reconciliation against the live library at revision 3089 | **pass with an exception**: 1,263 copies linked; 0 missing colour or text styles; 50 Header copies are plain shapes because the library has no "Analytics current" variant (section 12) |
| Structural | Penpot's own validator (`debug.validate()`) | — | **not-run** |
| Visual | Containment, minimum size, overlap of targets, contrast | lido-design `geometry_audit` over the built page, 126,521 checks | **pass with an exception**: 126,477 pass. 44 overlap flags, all on the 12 boards with the period menu open on "Choose epochs": 36 are the fields and the button standing on the menu they belong to, 8 are the open menu covering the information button of the card under it. An open menu covers what is under it; accepted |
| Visual | Text fits its box | Penpot's own render of every board, each text block measured against its box | **pass**: 132 boards, 25,694 text blocks, none wider or taller than its box. (The offline estimate flagged 46 sentences that begin with the ada sign, because it measures a paragraph in the face of its first character; the native measurement settles it) |
| Visual | Rendered review by eye | Penpot renders of: Treasury 1280 light (whole board), DReps 1280 dark, Treasury stale 768 light, DReps reading a value 375 dark, the prototype's DReps board; generator previews of the other families during drawing | **done for those boards; not every board was looked at** |
| Visual | Independent design critique (`/impeccable-design`) | — | **not-run**: the skill is not available here |
| Behaviour | Prototype walked in Penpot's viewer | — | **not-run**. The links were verified in the file data (above), not clicked |
| Behaviour | Keyboard, focus order, screen reader, reduced motion | — | **not-run**: specified in sections 4.3 and 11; a drawing cannot show them |
| Data | One epoch by hand against Koios | Epochs 667, 668, 670 and 671 of `totals` read directly; the boards' treasury, reserves, fees and deposit figures are that read | **pass** for those series. Donations, the active count, concentration, delegating addresses, turnout and the group split are sample data |
| Languages | Native review of the five drafts | — | **not-run**: unreviewed drafts |
| Implementation parity | — | — | **not-applicable**: nothing was built at the time of the design review |
| Implementation data (#484) | DRep network voting power, completed Preview epoch 1501 | 5 December 2026: application `GET https://preview-api.1694.io/analytics/dreps/voting-power-history?from=1501&to=1501`, read-only SQL against Preview db-sync (`drep_distr` joined to `drep_hash`), and Preview Koios `drep_epoch_summary?_epoch_no=1501` | **partial pass**: app and SQL agree on 3,145 credentialed snapshot rows and 501,941,352,550,991 lovelace, plus 208,292,607,642,350 always-abstain and 3,749,982,668,479 always-no-confidence. Their sum is 713,983,942,861,820 lovelace, matching Koios; Koios reports 3,147 entries, including the two automatic options. Snapshot credentials are not registered DReps or eligible voting power. The authenticated gateway, chart and table have not yet been independently compared |
| Implementation data (#484) | Live Preview, other series | `GET https://preview-api.1694.io/analytics/{treasury,governance-actions,voting-bodies,delegation}?from=1501&to=1501`, 5 December 2026 | **blocked**: treasury and governance-actions return 503, reporting the network is not configured. Voting bodies returns partial turnout and unavailable committee data. Delegation reports its staked-ada source unavailable (`network_not_configured`). These responses do not establish parity or zero values |
| Implementation behaviour (#484) | Treasury live page | Chromium, `https://preview.1694.io/en/analytics`, 5 December 2026 | **blocked**: the page displays “We could not load Analytics” after treasury API 503. Keyboard, visual width, zoom, theme, motion and screen-reader acceptance remain unverified |
| Implementation data (#484) | Mainnet db-sync parity | Mainnet promotion runbook | **not verified**: no evidence of the runbook's completed promotion gates was obtained. Preview is not Mainnet, even when used to exercise the release build |

### 14.4 Findings from the rendered review

| # | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| 1 | Major, fixed | Money in and out; Withdrawals enacted | One shared scale hid the ₳ 4M of income under the ₳ 131M withdrawal, and a second scale for the running total was unreadable | Fixed: two small charts per card, no second scale (section 4.1) |
| 2 | Major, fixed | Treasury balance | A fill under a line whose axis starts at ₳ 1.3B overstates the fall | Fixed: no fill unless the axis starts at zero |
| 3 | Major, fixed | Voting power, Deposits held | Solid stacked areas were heavy blocks of colour and hid the gridlines | Fixed: 22% bands with a full-colour line and the mark at the last epoch |
| 4 | Minor, fixed | Tables in half-width cards | Six columns ran into each other | Fixed: the date column is dropped where a half-width card has four series |
| 5 | Minor, open | Reading a value at 375 px | The panel covers the top half of a 200 px chart | Open. Proposed: on a phone the reading is a strip above the chart, not over it |
| 6 | Minor, open | Money in: outlined bars | 73 outlined bars side by side read as a fence at 588 px | Open. Outline is the derived cue (4.2); an alternative is one outline round the whole stack |
| 7 | Minor, open | Requested, enacted and expired | The card is shorter than its neighbour and leaves empty space above the source line | Open, cosmetic |

### 14.5 The Governance actions, Voting bodies and Delegation tabs (#489)

| | |
| --- | --- |
| Page | `27 Analytics`: 150 boards and 59,087 objects **added** at revisions 3132 to 3176. The 130 boards of #272 were first rebuilt and compared with the live page, object by object, and are untouched |
| Main boards | [`Governance actions — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=e3f1621d-50df-592c-9e19-86f86676c3f8) · [`Voting bodies — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=8fc94af0-6976-577e-815d-b4fe3feb1ba7) · [`Delegation — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=8eee4f26-e1ea-5ec1-be1d-48ddecc42384) |
| Prototype | Page `12 Prototype`, revision 3177: three boards added to the right of the last board, [`Analytics: Governance actions`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=6777a122-d2ec-582c-86e2-35ba65969e18&board-id=7200edff-4518-5f53-bf16-865ac378395a), [`Analytics: Voting bodies`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=6777a122-d2ec-582c-86e2-35ba65969e18&board-id=6c74efd8-e927-5ef4-9ba8-3a5acb2678df) and [`Analytics: Delegation`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=6777a122-d2ec-582c-86e2-35ba65969e18&board-id=957b4ff5-6058-5e7a-a97d-4e59dd717e1b). The tab rows of all five Analytics boards open each other; on the two boards that existed only six hotspots were added |
| Generator and reports | [1694-489-analytics-generator-and-reports.tgz](https://qm.2lovelaces.io/files?file=57b7603ceaef41d7bddb5f3202acc48c) (the module of the three tabs, the Koios read, the draft translations, the writers, the reports) |
| Renders | [1694-489-native-renders-r3177.tgz](https://qm.2lovelaces.io/files?file=94d7319939164cf5b8992f7b1ac2e8dc): Penpot's own render of the 150 boards and the three prototype boards, with the measurements |

Coverage, 150 boards:

| Family (each of the three tabs) | 375 | 768 | 1280 | 1536 | Themes | Languages |
| --- | :-: | :-: | :-: | :-: | --- | --- |
| Default | ✓ | ✓ | ✓ | ✓ | light, dark | de, sw, vi, ja, zh at 1280 and 375, light |
| As tables | ✓ | ✓ | ✓ | ✓ | light, dark | en |
| Loading | ✓ | ✓ | ✓ | ✓ | light, dark | en |
| Stale data | ✓ | ✓ | ✓ | ✓ | light, dark | en |
| One source down | ✓ | ✓ | ✓ | ✓ | light, dark | en |

Not drawn: the states listed at the end of section 9; a language in dark; 320 px and 200% zoom.

| Layer | Check | Method | Result |
| --- | --- | --- | --- |
| Structural | The 130 boards on the page are not changed by the build | Each rebuilt and compared with the read-back at revision 3131 by the signature of every object (type, name, box, fills, text); then, after the write, every one of the 51,272 objects read back and compared with its state before | **pass**: 130 of 130 identical before; 0 of 51,272 changed or missing after |
| Structural | The boards as written equal the build | Read-back of page 27 at revision 3176, object by object | **pass**: 59,087 of 59,087, none missing, none extra, the new boards after the old in the order built |
| Structural | Nothing else changed | Pointer of every other page before and after; component index, colour and text-style counts | **pass**: only page 27 changed in the first write and only page 12 in the second; library unchanged |
| Structural | Prototype | Read-back of page 12 at revision 3177 | **pass**: 1,483 objects added, 0 of the 28,340 that existed changed or missing, 0 links to a missing board, each of the five boards has a link to the other four |
| Structural | Library use | Reconciliation against the live library at revision 3131 | **pass with the exception of #272**: 1,076 copies linked; 0 missing colour or text styles; 75 Header copies are plain shapes for want of an "Analytics current" variant ([UI Build 12.13](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/488)) |
| Structural | Penpot's own validator | — | **not-run** |
| Visual | Containment, minimum size, overlap of targets, contrast | lido-design `geometry_audit` over the 150 boards, 138,781 checks | **pass**: 0 failed. The first run failed 8 contrast checks, one real defect: on the stale Voting bodies boards the "Last update" label lay on the average line of the committee chart. Fixed before the write (section 7.4, row 5) |
| Visual | Text fits its box | Penpot's own render of every board, each text block measured against its box | **pass**: 153 boards, 29,214 text blocks, none wider or taller than its box by more than 1.5 px. (The offline estimate flagged 9 that begin with the ada sign; the native measurement settles it, as in #272) |
| Visual | Rendered review by eye | Penpot renders of: Governance actions 1280 light, Voting bodies stale 1536 dark, Delegation 375 light, Voting bodies one source down 375 dark, Governance actions as tables 375 light, Delegation 375 light in Japanese, Voting bodies 768 dark, Delegation as tables 768 light. Generator previews of every family during drawing, including German and Japanese at 1280 px and Swahili, Vietnamese and Chinese at 375 px | **done for those boards; not every board was looked at** |
| Visual | Independent design critique (`/impeccable-design`) | — | **not-run**: the skill is not available here |
| Behaviour | Prototype walked in Penpot's viewer | — | **not-run**. The links were verified in the file data, not clicked |
| Behaviour | Keyboard, focus order, screen reader, reduced motion | — | **not-run**: specified in sections 4.3, 7.4 and 11 |
| Data | The figures on the boards | Koios read of 2 December 2026 (section head). Turnout is worked out from `proposal_voting_summary` by Q's reading of its fields: votes cast over the body's active voting power, the committee over seven seats | **Real**: every Governance actions figure; votes, shares and turnout; staked ada and the three parts of card 1 of Delegation; term ends and threshold. **Sample, badged**: committee names and seat history; delegation events; delegators; size bands. **Not checked by a second source** |
| Languages | Native review of the five drafts | — | **not-run**: unreviewed drafts, 184 new strings in each language |
| Implementation parity | — | — | **not-applicable**: nothing is built |

Findings from the rendered review of these tabs:

| # | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| 1 | Major, fixed | Delegations and changes of DRep at 375 px | Six-epoch bars rose far out of a chart scaled for single epochs | Fixed: the scale is of the bars drawn (section 4.5), and the #272 Treasury phone boards are redrawn (section 14.6) |
| 2 | Major, fixed | Share of each body that took part, stale | The "Last update" label lay on the average line | Fixed: the label stands above a short chart |
| 3 | Major, fixed | When committee terms end at 375 px | The credential and the date ran into each other | Fixed: the date goes under the credential on a narrow card |
| 4 | Major, fixed | Delegators by size, table view | Five column headings were cut short at half width | Fixed: short band names in the legend and the table, and a table that does not fit becomes blocks (section 7.4, row 3) |
| 5 | Minor, fixed | Delegations by size | Ten bars one under another made the card twice the height of its neighbour | Fixed: the two bars of a band stand side by side from 440 px |
| 6 | Minor, open | Actions submitted, by type, table view on a phone and a tablet | One block per epoch lists seven types and most are 0 | Open. Proposed: in the block form list only the types with a count, and "None submitted" for an epoch with none |
| 7 | Minor, open | Actions submitted, by type | With one scale for all rows a single action is a bar 4 px tall beside the 11 of epoch 638 | Open. The count beside each name and the table carry it; a scale per row would lose the comparison |
| 8 | Minor, open | Delegators by size of delegation | The three upper bands are thin and their end marks overlap | Open. The legend gives each figure; an alternative is to draw this card as shares of 100% |
| 9 | Minor, open | How each body voted, at 375 px | The card is about 2,300 px tall | Open. The table view is shorter; an alternative is to open one type at a time on a phone |
| 10 | Minor, open | Outcomes by type | Shorter than its neighbour, with empty space above the source line | Open, cosmetic, as finding 7 of 14.4 |
| 11 | Minor, open | Time to ratification and enactment | Actions ratified in the same epoch after the same wait are one mark on another | Open. The table lists each action; the rows under the chart give the count per type |

### 14.6 Boards of #272 redrawn in place (2 December 2026)

Approved by Darlington. Two changes to the generator, and every board they alter replaced: findings 9 and 12 of section 8.

| | |
| --- | --- |
| What changed | (1) On a phone the scale of a bar chart is the scale of the six-epoch bars drawn. (2) The DReps Voting power card draws the real always abstain and always no confidence series; its Sample data badge is gone and the board is 32 px shorter |
| Boards | 62 on page `27`: the 26 `Treasury…` boards at 375 px that show charts, and the 36 `DReps…` boards that show charts, in every state, theme and language. Each keeps its id, its place and its layer position; no other board moved. Revisions 3178 to 3239 |
| Prototype | Page `12`: `Analytics: DReps` redrawn at revision 3240 with its id, place, layer position, 12 hotspots and the 4 links into it kept |
| Read-back | **pass**: 23,033 of 23,033 new objects equal the build; 0 of the 87,215 other objects of page 27 changed or missing; board order the same; on page 12, 0 other objects changed and 0 links to a missing board; no other page and no library entry changed |
| Geometry and contrast | `geometry_audit` over the 62 boards, 55,436 checks: **pass with the exception of 14.3**, 20 overlap flags, all of them the open "Choose epochs" menu on its four boards |
| Text fit | Penpot's own render of the 63 boards: 11,361 text blocks, none over its box |
| By eye | Penpot renders of Treasury 375 light, DReps 375 dark and DReps 1536 light. Not every board was looked at |
| Renders and writer | [1694-489-fix-native-renders-r3240.tgz](https://qm.2lovelaces.io/files?file=14c833a05e964333a23c43e593ef1431); the writer and its report are in the generator archive of 14.5 |

### 14.7 Naming a donor (#490)

| | |
| --- | --- |
| Page | `29 Naming a donor` ([open](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=3cfbc864-3828-59af-846c-ddc453626944)), a new page added by an add-only write at revisions 3288 to 3303: 103 boards, 7,023 objects. No other page, component or style changed. The file was at revision 3287 before this ticket. The page was written at revisions 3288 to 3295, emptied at 3296 and written again from a corrected build at 3297 to 3303 (finding 8 below) |
| Main boards | [`Treasury donations: named — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=3cfbc864-3828-59af-846c-ddc453626944&board-id=d335cf59-58cb-515e-be40-b7884f08d4cd) · [`Name a donation: choose the name and the donations — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=3cfbc864-3828-59af-846c-ddc453626944&board-id=89b5cba3-f855-5c66-a137-02b5bbfcb61c) · [`Name a donation: signed message — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=3cfbc864-3828-59af-846c-ddc453626944&board-id=5217e8f5-d56d-5ab9-9847-8d3b5d2055b5) · [`My donations — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=3cfbc864-3828-59af-846c-ddc453626944&board-id=12367a33-aa7b-50f2-b92c-6fc012c18949) · [`Donor line: variants — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=3cfbc864-3828-59af-846c-ddc453626944&board-id=1cefb69d-b8ac-529e-a335-9c29a31be952) · [`Treasury donations: named — 375 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=3cfbc864-3828-59af-846c-ddc453626944&board-id=370b1c3d-d509-53d1-aedf-009923e55cac) |
| Flows | "Name a donation: from a donation row to a named donation and back" and "My donations: manage a name", on the page itself; 241 links, none to a board off the page. Page `12 Prototype` is not changed by this ticket |
| Generator and reports | [1694-490-donor-naming-generator-and-reports.tgz](https://qm.2lovelaces.io/files?file=90c9d9934cc44c54b470e792a5da7f25): the page module `dn.py`, the writers, the reports |
| Renders | [1694-490-native-renders-r3303.tgz](https://qm.2lovelaces.io/files?file=68f005c96b744d9b93fce92307de9ee1): Penpot's own render of all 103 boards, with the measurements |

**Coverage.** Screen × state × width × theme (L light, D dark):

| Family | States | 1280 | 768 | 375 |
| --- | --- | --- | --- | --- |
| The Donations card (`Treasury donations: …`) | named; paid from your wallet | L D | L D | L D |
| | nobody named; your name added | L | L | L |
| The dialogs (`Name a donation: …`, `Remove a name…`) | choose the name and the donations; signed message; named; remove | L D | L D | L D |
| | sign in first; this wallet did not pay; no name to add yet; waiting for wallet; cancelled in the wallet; failed, another address signed; challenge expired; a wallet that cannot sign a message; could not save; the wallet already carries a name; script address; address with no stake key; removed | L | L | L |
| `My donations` | the list | L D | L D | L D |
| | none from this wallet; sign in first | L | L | L |
| `Donor line: variants` (reference sheet) | ten variants | L D | L D | L D |
| `Account menu: My donations` (reference sheet) | — | L D | L | L |

Not drawn: section 5.2.7.

**Checks, each with its result** (3 December 2026):

| Layer | Check | Method | Result |
| --- | --- | --- | --- |
| Structural | The page as written equals the build | Read-back of page 29 at revision 3303, object by object (type, name, parent, box, fills, component, text) | **pass**: 7,023 of 7,023, none missing, none extra, board order as built |
| Structural | Nothing else changed | Pointer of every other page before and after; component index, colour and text-style counts | **pass**: no other page changed; library unchanged |
| Structural | Library use | Reconciliation against the live library (read-back at 3131; the library has not changed since) | **pass with an exception**: 442 copies linked, 0 missing colour or text styles; 30 Header copies are plain shapes because the library has no such variant (Analytics current; signed in with no current item), as on pages 27 and 28 |
| Structural | Links | Every hotspot's destination read from the file | **pass**: 241 links, 0 to a missing board, 0 off the page |
| Structural | Penpot's own validator | — | **not-run** |
| Visual | Containment, minimum size, overlap of targets, contrast | lido-design `geometry_audit` over the built page | **pass**: 17,739 checks, 0 failed. (A first build failed 12 overlap checks: the radio rows of the choice dialog were marked as a target around their own radio. Fixed before the page was written) |
| Visual | Text fits its box | Penpot's own render of every board, each text block measured against its box | **pass**: 103 boards, 3,635 text blocks, none wider or taller than its box. (The offline estimate flags the six sentences that begin with the ada sign, as in 14.3; the native measurement settles it) |
| Visual | Rendered review by eye | Generator previews of all 103 boards in contact sheets; Penpot's own renders of the card at 1280 light, 768 light and 375 dark, the choice dialog at 1280, the signed message and offline signing at 375, the named dialog at 768 dark, and My donations at 768 | **done for those; not every native render was looked at** |
| Visual | Independent design critique (`/impeccable-design`) | — | **not-run**: the skill is not available here |
| Behaviour | The journey of the ticket, from a donation row to a named donation and back to unnamed | The eleven steps followed through the links read back from the file (start board, hotspot, board reached) | **pass** in the file data: 11 of 11 steps land on the board expected, at 1280, 768 and 375 px (`journey-in-file-data.json` in the renders archive) |
| Behaviour | The same journey clicked in Penpot's viewer | Headless Chromium | **blocked**: the viewer loads the whole 1.2 GB file and the browser crashed before the first board was shown. To be walked by a person |
| Behaviour | Each proof case against `CardanoSignerService` | Read of the code at `a3e00bd2` (section 5.2.6) | **pass** as a reading; nothing was run against a service |
| Behaviour | Keyboard, focus order, screen reader, reduced motion | — | **not-run**: a drawing cannot show them. Intended: each dialog traps focus and returns it to the control that opened it; the choice of name is a radio group and the donations are checkboxes with the transaction, amount and date in their names; the result of a signature is announced politely |

**Findings from the rendered review:**

| # | Where | Finding | Severity | Outcome |
| --- | --- | --- | --- | --- |
| 1 | The card below 768 px | The wallets stood under the transaction with nothing saying they were who paid | Major | **Fixed**: the label "Paid from" |
| 2 | A donation paid from several wallets | "Is this yours?" under three addresses did not say which | Minor | **Fixed**: "Is one of these yours?" |
| 3 | The sample names | Two were names of real organisations | Major | **Fixed**: invented names; the note on each board says no real donor has been named |
| 4 | The account menu and the page | "Your donations" beside "My DRep profile" and "My voter page" | Minor | **Fixed**: "My donations" in both |
| 5 | The card at 1280 px | The stand-in for the neighbouring card was a tall empty box | Minor | **Fixed**: a short one |
| 6 | Offline signing at 375 px | The last character of the address fell to a line of its own in the command | Minor | **Fixed** |
| 7 | "Named" dialog | The line was captioned "What readers will see" after it was already public | Minor | **Fixed**: "Shown now" |
| 8 | My donations in the journey | The donation just named still read "No name" there | Major | **Fixed**: the page is drawn as it stands after naming; the page was rewritten (revisions 3296 to 3303) |
| 9 | Remove a name | "Remove name" is a primary button in the same blue as "Continue" | Minor | **Open**: left, since removing is reversible; a quieter button is the builder's or Darlington's call |
| 10 | The card, a named line | Four lines of small text under an address is a lot in a 237 px column at 1280 px | Minor | **Open**: accepted for the first version so that the statement is never cut; revisit with real names |

## 15. Decisions

**Approved by Darlington on 2 December 2026** ("okay"), as drawn:

1. The default period is the last 73 epochs (about a year), and a period is two epochs in the address.
2. Charts or tables is one switch for the whole tab, not one per chart.
3. No chart has two scales; pairs are two small charts in one card.
4. On a phone bars are grouped by six epochs; lines are not thinned.
5. At 1536 px the extra width is the side column of section 10.1.
6. No download and no embed in this pass.
7. A tab that is not built is hidden, not disabled.

**Decided by Darlington on 2 December 2026:**

8. What a donation is, and db-sync as its source (section 5.1).
9. A donor is named only after proving control of a paying wallet (section 5.1).
10. The five series colours are named `data-1` to `data-5` (section 12).
11. The owed tickets are filed in To Do (section 13).

**Proposed by Q in drawing the three tabs of #489 and approved by Darlington on 2 December 2026** ("the five choices are good"):

12. **Key figures.** Governance actions: submitted in the period, in voting now, enacted in the period, median time to enactment. Voting bodies: actions closed, and the turnout of DReps, stake pools and the committee. Delegation: the share of staked ada with a governance delegation, delegators, addresses that changed DRep, delegations under ₳ 500.
13. **Definitions.** The lists at the end of sections 7.1, 7.2 and 7.3.
14. **Seven types without colour.** One labelled row per type on a shared epoch axis, all in one colour; no plot has more than five series (section 7.1).
15. **Size bands.** Under ₳ 500, ₳ 500 to ₳ 10K, ₳ 10K to ₳ 100K, ₳ 100K to ₳ 1M, ₳ 1M and more; the lower edge is inside the band (section 7.3).
16. **Voting bodies shows all types at once**, with no type selector (section 7.2).

Also decided in drawing them: Outcomes covers the actions submitted in the period; "Live" is the fourth outcome; shares are of the votes cast and turnout is separate; an average counts each action once; Delegation's first card has three parts, not two; committee members are shown by name with their cold credential.

**Decided by Darlington on 3 December 2026, for naming a donor (#490):** the ten decisions of section 5.2.1.

**Proposed by Q in drawing #490 and approved by Darlington on 3 December 2026** ("all ok"):

17. **A new proof may replace the name a wallet already carries** for a donation, since whoever controls the wallet decides its name (section 5.2.3).
18. **Removing a name asks for no signature**, only the signed-in session of that wallet (section 5.2.3).
19. **The row "My donations" shows in the account menu only when the signed-in wallet paid a donation**, and the page is at `/my-donations` (section 5.2.5).
20. **A removed name leaves no public trace**; the server keeps a private record (section 5.2.8).
21. **When a profile is unclaimed or an entity's claim ends, the donor names taken from it leave with it** (section 5.2.8).
22. **Paying addresses are grouped by stake address** into one line per wallet (section 5.2.2).

**Decided by Darlington on 3 December 2026:**

23. **The stake key alone is the proof.** A name proves the stake key of a paying address, not who spent the ada; no payment-key signature is asked for in this version (section 5.2.6).

Open:

1. **Forfeited deposits inside the donation totals** (section 5.1): Q's reading of the rule, to confirm.
2. **The Net Change Limit after epoch 713.** The card shows the limit in force; whether earlier limits are kept as history is not decided.
3. **The Swahili, Vietnamese, German, Japanese and Chinese drafts** need their reviewers, now with 184 more strings each.
4. **Where a committee member's name comes from.** The boards show names, as the Who voted card of [spec 14, section 5.4a](14-governance-actions.md) does; the chain holds none. The source is the builder's to confirm in [UI Build 12.11](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/486); without one the row shows the credential alone.
5. **The turnout denominators** (section 14.5, Data): Q's reading of the Koios fields, to be settled by the tally function of UI Build 8.2.
6. ~~Findings 9 and 12 of section 8~~ Done on 2 December 2026 (section 14.6).
7. **The open findings 6 to 11 of section 14.5.**

## 17. Analytics language review record (#483)

The frame and all five tabs use the six shared catalogs under `analytics`.
The #272 and #489 design dictionaries were reused and adapted to the implemented
whole-message ICU contracts. Automated catalog and browser checks are technical
verification, not approval of these language drafts.

| Language | Human reviewer | Review date | Correction MR / evidence | Status |
| --- | --- | --- | --- | --- |
| German | Not assigned | — | — | Pending human review |
| Swahili | Not assigned | — | — | Pending human review |
| Vietnamese | Not assigned | — | — | Pending human review |
| Japanese | Not assigned | — | — | Pending human review |
| Simplified Chinese | Not assigned | — | — | Pending human review |

Reviewers use the existing Weblate workflow; its correction MR is the review
evidence. A maintainer records a name, date and correction/review MR only after
that speaker has actually reviewed the running screens. Retain the independent `passed` and
`epochs` placeholders in the Net Change Limit sentence when changing word order.
Established cognates and protocol labels identical to English are individually
inventoried in `known-english.json`; they are not blanket permission to leave
new interface prose untranslated. Value-only patterns and the shared invariant
names (`DRep`, `DReps`) need no entry, as everywhere else in the catalogs.
