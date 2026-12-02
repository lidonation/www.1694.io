# 11 — Analytics

Design specification for [#272](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/272). **Design only.** No route, endpoint, query, chart code or translation file is implemented by this document.

| | |
| --- | --- |
| Ticket | [#272](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/272) |
| Status | Drawn; the choices of section 15 were approved by Darlington on 2 December 2026. The frame, the Treasury tab and the DReps tab are drawn; Governance actions, Voting bodies and Delegation have their chart lists and data requirements here and are not drawn (section 7). Translations are unreviewed drafts. No accessibility conformance and no implementation is claimed |
| Code baseline | `release/2.0.0` at `46ce5d92`, read 2 December 2026 |
| Governing references | [Brief](01-redesign-brief.md), [shell, tokens and home](03-design-system-and-shell.md) (sections 2.4, 5 and 6.3), [directory figures](05-drep-discovery.md) (section 3.1), [tabs as routes](07-activity-and-governance.md) (section 3), [governance actions](14-governance-actions.md), [groups](15-mbos-and-groups.md) |
| Design source | Penpot file `1694.io 2.0`, page **`27 Analytics`** ([open](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fcecc0ac-8353-511a-a022-864ac5fe99ab&board-id=07d5a791-a537-5f7d-ae68-b38ef48233ee)), written at revisions 3090 to 3129: 130 boards, 51,272 objects. Prototype page `12`, revision 3130. The file was at revision 3089 before this ticket |
| Chain figures on the boards | Read from Koios on 2 December 2026, epoch 671: treasury, reserves, fees and deposits per epoch (`totals`), registered DReps and their voting power per epoch (`drep_epoch_summary`), treasury withdrawal actions (`proposal_list`). Every other series on the boards is sample data and carries a "Sample data" badge on the board; the badge is not part of the page |

## 1. Job, scope and boundaries

A visitor arrives from **View analytics** on the home page, or from Analytics in the header, the mobile menu or the footer. They want to see how the treasury, the DReps and governance have changed from epoch to epoch, and to be able to check each number: what it counts, its unit, where it comes from and how fresh it is. No wallet is needed and nothing on the page can be changed by the reader except the period and the view.

In scope: the frame of the page (header, tab row, period, chart-or-table switch, key figures, the anatomy of a chart card and of its table, definitions, every state), the Treasury tab and the DReps tab in full, and the chart list with its data requirement for the three tabs that are not drawn.

Out of scope: application code; the three remaining tabs as drawings (one further design ticket, section 13); per-DRep rankings, which stay in the directory ([spec 05](05-drep-discovery.md)); budget proposals and off-chain funding, which have their own pages ([spec 09](09-budget-proposals.md), [spec 15](15-mbos-and-groups.md)) and are reached from "Withdrawals by group"; downloads and embeds (not asked for; section 15, item 6).

## 2. Routes and what the address carries

Each tab is its own page, as on a profile ([spec 07, section 3](07-activity-and-governance.md#3-route-mapping-and-navigation)). A tab is a link with `aria-current="page"`. "Analytics" is the `h1` on every tab; the tab's name is an `h2` that is not drawn. The address alone decides the tab, the period and the view. Nothing is kept in storage.

| Tab | Route | Drawn |
| --- | --- | --- |
| Treasury | `/analytics` | Yes |
| DReps | `/analytics/dreps` | Yes |
| Governance actions | `/analytics/governance-actions` | No, section 7 |
| Voting bodies | `/analytics/voting-bodies` | No, section 7 |
| Delegation | `/analytics/delegation` | No, section 7 |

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

The same figures, newest epoch first, full figures, right-aligned in `Source Code Pro`: Epoch, Ended (the date), then one column per series. Six rows show, then "Show all 73 epochs" opens the rest in place. A real `table` with a caption (the card's title) and column headers. Where a half-width card has four series the date column is left out; on a phone a table of more than three columns becomes one block per epoch with each figure on its own line (`Treasury: as tables — 375`). The turnout chart's table lists actions, not epochs: Governance action, Closed, DRep turnout. Cards that are already a list of figures (Requested, enacted and expired; Net Change Limit; Withdrawals by group) are the same in both views.

### 4.5 A wide time series on a phone

The whole period stays on the screen at 375 px; nothing scrolls sideways. A line keeps every epoch, since a line needs no width per point. **Bars are grouped six epochs to a bar** (30 days) and the unit line says so; the table still lists every epoch. Three epoch labels show. The reading panel takes the top of the chart.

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
| 9 | Withdrawals by group | One bar per group, and "No group linked" | Ada enacted in the period by the group whose published record names the action. Each group's name links to its page | The curated table of group, cycle and action of [UI Build 10.3](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/369) | Not until that lands | Epoch 571 (first enacted withdrawal) |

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

**Naming a donor (decided by Darlington, 2 December 2026):** "User will need add prove they control the wallet." A donation is shown with its transaction and its paying address and with no name. A person or organisation can put a name to a donation only after proving they control a wallet that paid it, by signing with it; nothing is named from a guess, a label list or a claim alone. This is not drawn. It follows the wallet verification of [UI/UX 17](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/364) and has its own design ticket (section 13).


## 6. DReps tab (`/analytics/dreps`)

The five figures of the directory ([spec 05, section 3.1](05-drep-discovery.md#31-governance-figures)), each across epochs, **with the same definitions so the two pages agree**. Key figures: Active / registered DReps, Voting power, Held by the largest 10 DReps, DRep turnout: the directory's values for the last epoch of the period.

| # | Card | Kind | What it shows | Source | Served today | On record from |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Voting power | Stacked bands, full width | Delegated to DReps, always abstain, always no confidence at the start of each epoch | Local [`drep_epoch_stake`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/46ce5d92e/backend/src/migrations/1778300000000-AddDrepEpochStakeTable.ts) and the newer `governance_stake_epochs` snapshots | Current epoch only | The first epoch the table holds **(check: builder)**; the chain has it from epoch 508 |
| 2 | Active and registered DReps | Two lines | Both counts at the start of each epoch | Registered: Koios `drep_epoch_summary.dreps`. Active per epoch is not stored anywhere today | Current counts only | Epoch 508 |
| 3 | Voting power concentration | Four lines, 0 to 100% | The share of the voting power delegated to DReps held by the largest 10, 25, 50 and 100. The two automatic options are left out. **Derived** | Computed from card 1's table | Current epoch only (`ceb622fe9`) | As card 1 |
| 4 | Addresses delegating to DReps | Line | Distinct stake addresses delegating to a DRep at the start of each epoch | Local `drep_delegators` is the present state only. **The history is new data** | Current count only | The epoch the history starts being kept; earlier epochs show "Not on record before epoch N" in the chart |
| 5 | DRep turnout per governance action | One mark per closed action at its closing epoch, 0 to 100%, and a line for the average of the last 6 epochs | The share of active DRep voting power that voted. **Derived** | Local `proposal_votes.voting_power_lovelace` against active voting power | The 6-epoch average only (`ceb622fe9`) | Epoch 508 |

## 7. The three tabs that are not drawn

The chart lists are fixed here so the data work can be ticketed. They are drawn in the further design ticket of section 13, on this frame, with no new part.

| Tab | Charts | Source | Served today | On record from |
| --- | --- | --- | --- | --- |
| Governance actions | Actions submitted per epoch by type · outcomes by type (enacted, expired, dropped, live) · the number live over time · epochs from submission to ratification and to enactment · deposits locked | Local `proposals`, `proposal_votes`, `governance_epochs` | The list and per-action figures; no totals or series | Epoch 507 |
| Voting bodies | For each type of action, how DReps, the Constitutional Committee and stake pools voted and what share of each body took part, showing only the bodies that vote on that type ([spec 07, section 7.2](07-activity-and-governance.md)) · committee seats, term ends and size against the minimum | `voter_role` on `proposal_votes`; committee from local `committee_epoch_states` and `committee_epoch_members`; pool voting power from `governance_stake_epochs` (body `spo`) or Koios `pool_voting_power_history` | Per-action tallies only | Votes from epoch 507; pool voting power in Koios from epoch 209 |
| Delegation | Ada with a governance delegation against ada without, per epoch · delegations and changes of DRep per epoch, by count and by ada · delegators per epoch · delegations by size, with the band under ₳ 500 that Pulse groups ([#273](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/273)) as its own band | Delegation events in local `drep_timeline_event`; `drep_epoch_stake`. Total staked ada per epoch is not stored | Nothing | Epoch 508; total staked ada needs a new series |

## 8. Findings from reading the data

1. **Koios `totals` does not carry donations or withdrawals.** The ticket expected `treasury_donation` and `treasury_withdrawal` in the same row as the pots. Both are null for every epoch (2 December 2026). Withdrawals come from the local proposals tables (cards 3 to 5). **Closed 2 December 2026:** donations are read from db-sync (section 5.1).
2. **The treasury can rise by more than its epoch income.** In two epochs of the last year it rose by about ₳ 20M more than the usual income. The pots do not say why; the ledger allows only the five ways in of section 5.1, so such a rise is a donation in a transaction or a forfeited deposit, and db-sync will say which. Not verified: there was no db-sync to read on 2 December 2026. The boards split the income for the drawing and are marked Sample data.
3. **"From fees" is small.** At a growth rate of 0.2 the fees part is about ₳ 8K an epoch against about ₳ 3.6M from the reserves, so its bar is a hairline. It is kept because it is true and the table shows the figure; the sentence under the chart says "nearly all of it from the reserves".
4. **The amount per withdrawal action is held** in `proposal_withdrawals.amount_lovelace`, which closes the ticket's "(check: builder, where the amount is held)".
5. **The current treasury balance already reads Koios** (`KOIOS_TREASURY_URL`), which is the choice [#261](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/261) left open. The history can read the same source.

## 9. States

Each state is drawn at 375, 768 and 1280 px in light and dark. They agree with the Governance Outlook ([spec 03, section 5](03-design-system-and-shell.md#5-home)): the same source badge, the same stale badge and rule, the same "Try again".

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

Not applicable, with the reason: **empty** in the sense of "no records at all" (the treasury series exist on every network from its first epoch; the nearest case is the period before the data, above); **permission variants** (the page is the same for a visitor, a connected holder and a DRep); **success** (nothing is submitted).

## 10. Widths

| Width | Layout |
| --- | --- |
| 375 px | One column. Section select for the tabs. Period, its caption and the switch stacked. Key figures two by two. Charts 200 px tall; bars grouped by six epochs; three epoch labels |
| 768 px | One column of charts at full width, 240 px tall (the first 280 px). The tab row fits. Key figures two by two |
| 1280 px | Controls on one row. Key figures four across. The first chart full width, the rest two to a row, cards in a row of equal height |

### 10.1 At 1536 px

The 1280 px layout is not stretched. **The extra width is a side column** of 320 px at the right, beside the key figures and the charts: "On this tab", the charts of the tab as links that move focus to each card, and "About these figures", which says what Derived and Curated mean. The charts keep two to a row in the remaining 1,096 px, so a half-width chart is 536 px wide against 588 px at 1280 px and no chart is drawn wider than at 1280 px except the first. The side column follows the charts in the document, so reading order is the charts first. Definitions stand in three columns; no line of running text is longer than at 1280 px. Drawn: `Treasury — 1536` and `DReps — 1536`, light and dark. Other states and the languages take the same layout.

## 11. Themes, languages and accessibility

- **Themes.** Every board is drawn in light and dark from the same roles; no chart colour is set by hand.
- **Languages.** The default state of both tabs is drawn in German, Swahili, Vietnamese, Japanese and Simplified Chinese at 1280 and 375 px in light, and in Japanese at 1280 px in dark ([brief, section 7](01-redesign-brief.md#7-coverage-matrix)). Interface strings come from `frontend/messages/<locale>.json`. **The translations on the boards are unreviewed drafts** and go to the community reviewers with the other drafts. Epoch numbers, ada amounts and source names are not translated; dates follow the locale.
- **Sentences are built from whole messages with placeholders**, never from fragments, because word order differs: the Japanese sentence for the Net Change Limit puts its two epoch counts in the other order.
- **Accessibility expectations** (intended, not tested): the tab row is a `nav` of links; the chart is one tab stop with arrow-key reading (4.3); the sentence under each chart is its text alternative and is not hidden; the table view is reachable from the keyboard and is a real table; no information is in colour alone (4.2); text and marks meet 4.5:1 and 3:1 on their surfaces in both themes; every target is at least 44 px; nothing moves on its own, and the reading line follows the pointer without animation.

## 12. Library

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
| 15 | [UI/UX 23: Design naming the donor of a treasury donation, after they prove they control the wallet that paid it](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/490) | [UI Build 12.1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/476), [UI Build 12.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481) |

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
| Data | One epoch by hand against Koios | Epochs 667, 668, 670 and 671 of `totals` read directly; the boards' treasury, reserves, fees and deposit figures are that read | **pass** for those series. Donations, the active count, the three-way voting power split, concentration, delegating addresses, turnout and the group split are sample data |
| Languages | Native review of the five drafts | — | **not-run**: unreviewed drafts |
| Implementation parity | — | — | **not-applicable**: nothing is built |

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

Open:

1. **Forfeited deposits inside the donation totals** (section 5.1): Q's reading of the rule, to confirm.
2. **The Net Change Limit after epoch 713.** The card shows the limit in force; whether earlier limits are kept as history is not decided.
3. **The Swahili, Vietnamese, German, Japanese and Chinese drafts** need their reviewers.
