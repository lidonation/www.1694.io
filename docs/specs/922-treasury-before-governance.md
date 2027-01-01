# Treasury payments before governance (#922)

Before DReps could vote, ada left the treasury through Move Instantaneous Rewards (MIR) certificates. This spec settles how 1694.io names, counts, stores and shows those payments. Tickets #923 to #937 (without #933) and the gateway ticket [infrastructure #135](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/work_items/135) build it. The [label table](#the-label-table), the [stored group](#how-the-group-is-stored) and our [API routes](#our-api-route) are built. The proposals page and the page of the group show [the group](#how-the-group-is-shown). The treasury page, the Catalyst panel and the page of a stake address read the routes. The routes answer 503 until the gateway has [its own](#the-gateway-route).

**Waiting for approval by Lido Nation:** the points in [Decisions to confirm](#decisions-to-confirm).

## Starting point

The totals and counts come from the reading of our db-sync on 30 December 2026 that the ticket records. The rest was read on 31 December 2026 from our public API, Koios and the [investigation report](https://www.adaredemptiontransparency.com/investigative-report.pdf).

| Fact | Value |
| --- | --- |
| Paid from the treasury | 302,274,674.814947 ada in 121,598 payments to 59,285 addresses, from January 2021 to July 2024. The epoch figures of our live API add up to the same total |
| Nine large transfers, to two wallets | 290,742,586.575824 ada. The certificates of the nine transactions add up to the same total |
| Small payments | 11,532,088.239123 ada in 121,589 payments, in eight epochs |
| Paid from the reserves | About 913 million ada: about 593.5 million in July 2020, 1.24 million in June 2021, 33,000 in August 2021, and 318,199,980 in October 2021 |
| Test from the reserves | Epoch 297. The report gives 600 ada for test transactions |
| End of MIR certificates | The Chang upgrade, 1 September 2024 |

Three things were found while writing this spec, and they change later tickets:

1. **One transaction can hold both kinds of payment.** Transaction `67b355dc…9e38a56` in epoch 278 pays the large transfer and 187 small payments (1,076.007467 ada). So a transaction cannot belong to one withdrawal only, as #934 asks. A payment can.
2. **Five of the ten large transactions have a note about their purpose**: four of the nine treasury transfers, and October 2021. All notes are listed under [Notes already read](#notes-already-read). #923 starts from them.
3. **The transaction of October 2021** is `03b02cff29a5f2dfc827e00345eaab8b29a3d740e9878aa6e5dd2b52da0763c5`, on 23 October 2021. It paid six wallets.

## Names

| Where | Text |
| --- | --- |
| Page title, links, search | Treasury payments before governance |
| Address | `/analytics/treasury-before-governance` |
| Chart series and table column, in place of "Pre-Conway treasury rewards" | Paid before governance |
| Chart series for withdrawals, in place of "Withdrawals paid" | Governance withdrawals paid |
| Group of off-chain proposals | MIR withdrawals, slug `mir-withdrawals` |
| Label of the group, where others say "DAO" or "Open-source project" | Historical record |
| Approval line, where other cards show a vote | Approved by genesis keys, no governance vote |
| One item, on the page | Entry |
| One item, in the group | Withdrawal |

"MIR" is always explained at its first use on a page. The word "withdrawal" is used for these payments only inside the group, where the label and the approval line stand beside it. A wallet's own page says "payment" (#929).

The address sits under Analytics because the chart there leads to it. It is not a new tab.

## Requirements

### What was decided

- **R1** These payments are not governance actions. They are in no DRep, voting, action or "Withdrawals enacted" figure, and "Withdrawn in the period" does not change.
- **R2** Reserve payments are shown apart, with their own total. No total, chart, sentence, API field or export adds them to the treasury.
- **R3** The payment of October 2021 shows its amount, date, transaction and a link to the report, with "Commissioned by Input Output" beside the link. It has the same layout as every other entry and no text of ours about its purpose. Its page also shows the transaction's note, copied exactly.
- **R4** Small payments are shown as totals for each entry. We do not list, export or search the people who received them, and say so on the page.
- **R5** Amounts, dates, recipients and transactions are read from the chain through the gateway. The label table (#924) stores only our labels and their sources. The one exception is the frozen record in [Stored and live data](#stored-and-live-data).

### Counting

- **R6** An entry is one pot, one epoch and one kind, as defined in [What one entry is](#what-one-entry-is). There are 17 treasury entries and five reserve entries.
- **R7** Every payment belongs to exactly one entry. A transaction can appear in two entries. Each then shows only its own part of the amount and links to the other.
- **R8** Every amount is the amount paid. The certified amount is shown only on the page of a withdrawal, beside the paid one, with the reason when they differ.
- **R9** The test of epoch 297 is listed in the reserves cycle, labelled "Test", and is in no total or count of money paid.

### Purpose

- **R10** A purpose is confirmed only with a source, the day it was read and the person who checked it. The note in the transaction counts as a source for what it says, and no more.
- **R11** Without that, the entry reads "Purpose not confirmed", with a ring icon. It has no guess, no "probably" and no link to Catalyst. Its amount, date and transactions show as usual.
- **R12** A private person is never named. A wallet address is shown only for the nine large transfers and the payment of October 2021. The page of a stake address can still show the payments to that address (#929).

### Page and chart

- **R13** The page explains the certificates, then lists the treasury entries and the reserve entries in two sections, newest first. It has the columns date, purpose, paid, recipients, transactions and source.
- **R14** The "Out" chart draws payments before governance as a second series, with its own colour, stripes, border and legend entry. A line marks the Chang upgrade when it is in the period.
- **R15** The sentence above the chart keeps what it says today about income, then names both paid amounts and does not add them. A period with only one kind names only that kind. A period with neither says that nothing was paid out. The table view has the same figures.
- **R16** While the page loads, the explanation shows and the figures are placeholders. When the gateway cannot answer, the API gives 503 and the page shows the error with "Try again". It never shows a zero, a stored amount or labels without amounts. The chart keeps the unavailable state it has today.
- **R17** A network without such payments shows one line, "This network has no payments from before governance."

### Group of withdrawals

- **R18** The group has five cycles: 2021, 2022, 2023, 2024 and "Reserves, 2020 to 2021", as in [Group and cycles](#group-and-cycles). All are closed. 2024 opens first.
- **R19** The group has no logo, official site, manager or participation link. Its decision process says that at least five of seven genesis keys signed, and that there was no governance vote.
- **R20** A withdrawal has no poll, vote, proposer, requested amount, voting dates or "remaining". Those parts are left out, not shown empty.
- **R21** No withdrawal changes the awarded or paid total of an entity, of the entity directory or of all programs. No entity is tied to the group.
- **R22** The page of a withdrawal shows the facts in [Page of a withdrawal](#page-of-a-withdrawal).
- **R23** The records are in the group's list, search and CSV. They send no notification and are never shown as new.

### Other places

- **R25** A Catalyst award names the transfer that paid for its fund only when the label is confirmed. A transfer that covers several funds is shown on each of them, and its amount is not split. No total changes (#928).
- **R26** A stake address's own page lists the payments to that address, with date, epoch, amount and pot. It calls them payments, and they are in none of the address's impact figures. An address without any shows no empty section (#929).
- **R27** The activity history shows the nine large transfers and the end of MIR certificates once each, on their own dates, and no small payments. Learn links to the page, and search finds it by "MIR" and "genesis keys" (#930).

### Everywhere

- **R24** Everything works at 375 px, by keyboard and with a screen reader, in both themes and all six languages. Colour is never the only sign.

## What one entry is

A **payment** is what one address was paid from one pot in one epoch, as the gateway returns it. It is the paid amount, not a certificate: an address can be certified more than once and paid once. In August 2021 the reserves had 64,168 certified rows for 32,085 addresses.

An entry has a **pot** (treasury or reserves), an **epoch** and a **kind**:

- **Transfer**: the payments of one million ada or more.
- **Round**: all other payments.

A treasury epoch that has both gives two entries. A reserve epoch is never split, so its kind is transfer in epoch 298 and round in the others, whatever the size of a single payment.

The paid amounts on record do not name a transaction. #934 ties each payment to the certificate or certificates that it came from, under the ledger rules of that epoch. A certificate that paid nothing adds nothing to its transaction's part, and that transaction is still listed, with the reason.

The epoch is the one in which the transaction was made. This is also how the gateway and the chart count it. The money could be spent from the next epoch.

| Pot | Transfers, by epoch | Rounds, by epoch | Entries |
| --- | --- | --- | --- |
| Treasury | 241, 278, 320, 341, 374, 409, 441, 471, 495 | 242, 247, 278, 298, 300, 322, 341, 374 | 17 |
| Reserves | 298 | 208, 271, 285, and 297 (test) | 5 |

The gateway's batch in infrastructure #135 is one epoch and one pot. It returns each payment of a million ada or more, so #925 makes the entries from it: 14 treasury batches become 17 entries. To split transactions and recipients correctly, the gateway must also give the transactions, amount and number of recipients of the small payments apart from the large ones. **#135 needs this added**, as in [the gateway route](#the-gateway-route).

The gateway also lists large payments in the reserve batches. #925 drops their addresses, except for epoch 298, because a large reward can belong to a private person.

An entry's ID is `mir-<pot>-<epoch>-<kind>`, such as `mir-treasury-278-round` or `mir-reserves-298-transfer`. It is the key of the label (#924), of the API (#925, #931) and of the withdrawal's page. It never changes.

The title of an entry is its confirmed purpose, such as "Project Catalyst Fund 9". Without one, it is "Transfer, epoch 495" or "Small payments, epoch 374". The payment of October 2021 is "Payments to six wallets, epoch 298".

## Purpose

| State | On the page | In the group and on its page |
| --- | --- | --- |
| Confirmed | The purpose in words, and the source | Badge "Purpose confirmed", the purpose as title, the source and the day it was read |
| Not confirmed | Badge "Purpose not confirmed", and "No source found yet" | The same badge, a neutral title, and "No source that we checked says what these payments were for" with a link to the feedback form |
| October 2021 | "See the investigation report", and the link | No badge. The note and the report link |

The badge is grey, not a warning colour: nothing is wrong with the payment, we only lack a source. A label that is not confirmed is never sent by the API, so its text cannot leak.

### Notes already read

Read from Koios on 31 December 2026. The other four large transfers (241, 441, 471 and 495) have no note. The notes of the small payments, and what every entry was for, are in [the record of #923](../implementation/923-early-treasury-purposes.md).

| Epoch | Transaction | Note, copied exactly | What it can confirm |
| --- | --- | --- | --- |
| 278 | `67b355dc…` | `{"0":{"issue":"github.com/input-output-hk/cardano-ledger-specs/pull/2010"}}` | Nothing about the purpose |
| 320 | `924f59da…` | `{"0":{"catalyst":"proposal-rewards-seed-fund"}}` | Project Catalyst, without a fund |
| 341 | `70b368bf…` | `{"0":{"catalyst":"seed-fund8"}}` | Project Catalyst Fund 8 |
| 374 | `911bbe13…` | `{"0":{"catalyst":"seed-fund9"}}` | Project Catalyst Fund 9 |
| 409 | `4b4ca196…` | `{"0":{"x-rate":"0.3893","catalyst":"seed-catalyst-fund"}}` | Project Catalyst, without a fund |
| 298, reserves | `03b02cff…` | `{"0":{"presale-escrow":"Moved from reserves to ada pre-sale redemption escrow"}}` | Shown as it is (R3) |

A note does not say who controls a wallet. [#923](../implementation/923-early-treasury-purposes.md) has what is known.

## Page

`/analytics/treasury-before-governance`, for July 2020 to September 2024. #927 builds this.

1. Title, and one sentence that says these were not governance actions.
2. **How these payments were approved**: MIR certificates, five of seven genesis keys, who held the keys, that there was no governance vote, and what replaced the certificates.
3. **Paid from the treasury**: the total, the nine transfers and the small payments, then the table.
4. **Paid from the reserves**: what the reserves are and why they are not in the total above, their own total, then the table.

"No governance vote" is the wording everywhere. "Without a vote" would be wrong for Project Catalyst, whose voters chose the projects that the money paid for.

The page uses the shared [`Table`](../../frontend/src/components/ui/Table.tsx), whose rows become blocks on a phone. On Mainnet each entry links to the withdrawal's page: a confirmed purpose is the link, and otherwise the line that says what was paid. The page is linked from the chart, the site map and `llms.txt`. Only its English version is indexed, as for the other pages in `sitemap.xml`.

- One transaction is a link. More open in a dialog, 25 at a time, because an entry has up to 322. A transaction that is in two entries names the other one and links to its page (R7).
- A source link shows the site it leads to. Its accessible name adds what the source supports.
- Until a reviewer has checked the label of October 2021, the API sends no report link, and the entry reads like any other without a label.

## Chart

#926 builds this. The API already returned `legacyTreasuryRewards` for each epoch, so it needs no new data and the field keeps its name. The second series, its legend entry and its table column are there only when the period has such a payment. The link to the page comes with #927.

| Series | Look | Source |
| --- | --- | --- |
| Governance withdrawals paid | `data-1`, solid | `paid` |
| Paid before governance | `data-2`, horizontal stripes with a border | `legacyTreasuryRewards` |

An example of the sentence, for epochs 440 to 630: "₳ 414,873,507.00 was paid in governance withdrawals. ₳ 204,280,000.00 was paid from the treasury before governance." It follows the present text about income (`flowSentence`), which stays. The reserves are in neither the chart nor the sentence.

## Group and cycles

| Cycle | Slug | Withdrawals | Paid, in ada |
| --- | --- | --- | --- |
| 2021 | `2021` | 7 | 7,954,945.141904 |
| 2022 | `2022` | 6 | 81,108,324.809660 |
| 2023 | `2023` | 2 | 58,931,404.863383 |
| 2024 | `2024` | 2 | 154,280,000.000000 |
| Reserves, 2020 to 2021 | `reserves` | 4, and the test | About 913 million, never in the group's total |

The group's total is that of the four yearly cycles: 17 withdrawals and 302,274,674.814947 ada. A cycle starts and ends on the days of its first and last payment, which #934 collects.

What #935 changed in the data model:

- `mechanism.kind` gets the value `genesis-keys`. `none-published` would be wrong, because the process is known.
- `kind` is `Group`, `kindLabel` is "Historical record", `fundingModel` is `not-applicable`, and `logo`, `participation` and `relatedOrganisation` are `null`. The schema refused cycles and a mechanism for such a group before, and `officialUrl` had to be an address.
- A withdrawal is an `award` with a `mirWithdrawal` block, as Amaru's agreements are an `award` with an `agreement` block.
- `requested`, `awarded` and `paid` have a new availability, `not applicable`. The amounts are only in the block, as lovelace in text. A sum over awards then cannot pick them up by mistake (R21). [`requestedFigure`](../../backend/src/actions-proposals/proposal-funding.ts) turns the requested amount of most awards into "not published", so it leaves these records out, as it does for agreements.
- The import refuses a record without its transactions, certified amount or paid amount. Any other fact can be missing.
- The group is not in `GROUP_SOURCES`.

Filters are purpose (Project Catalyst, other confirmed purpose, not confirmed) and pot. The list sorts by date and by amount. The figures of a cycle are the amount withdrawn and the number of withdrawals. The figure is "Paid from the reserves" in the reserves cycle.

### How the group is stored

- The migration `MirWithdrawals1798711200000` writes one `funding_groups` row and five `funding_cycles` rows. It builds them from [the details of #934](../implementation/934-mir-withdrawal-details.md) and [a file with the facts about the group and its cycles](../../backend/src/funding-groups/data/mir-withdrawals-group-2026-12-31.json). `down` removes them.
- Only a group whose mechanism is `genesis-keys` can be `not-applicable` and still have cycles and filters. The schema and the trigger `funding_directory_no_process` both check this. It is also the only group that can have no `officialUrl`.
- Its cycles have the round `record`, which means payments and no vote. Only they can hold a `mirWithdrawal` block.
- A list shows `transactionCount`, and the time of the first and the last transaction as `firstTransactionAt` and `lastTransactionAt`. The transactions themselves are only in the record of one withdrawal, because an entry can have hundreds.
- No label is copied. The title, the purpose filter and `paymentLabel` come from the label table when the API is read, and only once somebody has checked the label. Until then the title is neutral, such as "Transfer, epoch 374", and the purpose is "Not confirmed".
- `GET /funding-groups/mir-withdrawals/cycles/<cycle>/summary` has the kind `historical-record`, with the pot, the amount paid and the number of withdrawals. A cycle has one pot, and the test counts in neither figure.
- The CSV of a cycle has the pot, the epoch, the amount paid in lovelace and whether it is the test, each in its own column. `requested`, `awarded` and `paid` stay "not applicable" there too.
- The page of a withdrawal shows its steps and sources, and leaves out the vendor, vote, lump sum and Catalyst parts. #937 adds its facts.

This compares the stored amounts with the live API, for every epoch. Run it from `backend/`. It needs no key and no database, and fails when an epoch differs:

```sh
node --require ts-node/register scripts/check-mir-withdrawals.ts
```

### How the group is shown

- The proposals page lists each withdrawal on [its own card](../../frontend/src/components/budget/MirWithdrawalCard.tsx), with the purpose, amount paid, date, recipients and pot. It has no requested amount, poll, voting date or "remaining".
- The date is the first transaction, and also the last when that was another day. Sorting uses the last one, so "Date paid" opens on the newest withdrawal. "Amount paid" is the only other sort. A sort that another group left in the address falls back to the date.
- The filter "On chain" is not offered, and the API drops it. No withdrawal has a governance action.
- Search finds a withdrawal by its title and by the ID of any of its transactions. A transaction that paid two withdrawals finds both. The CSV has what the search finds.
- When a purpose on the page is not confirmed, the list ends with "No source that we checked says what these payments were for" and the button of the feedback form. Each card has the badge.
- The page of the group has its five cycles, their figures and who approved the payments. It asks for no treasury contracts.
- The group card and the page of the group link to `/analytics/treasury-before-governance` (#927).
- Agents read the figures as `withdrawnAda`, or as `paidFromReservesAda` in the reserves cycle, so the two pots never share a name.
- The sitemap lists the cycles and the withdrawals.

## Page of a withdrawal

It uses the existing address of an off-chain proposal, `/cardano-governance-proposals/<ID>`. Its facts, in this order:

1. Title, purpose badge and one sentence on what it is. A reserve payment adds "Paid from the reserves, not from the treasury. It is in no treasury total."
2. Paid, certified, pot, date or first and last date, epoch and the epoch from which it could be spent.
3. Recipients. A round adds the smallest, middle and largest payment. A transfer has its wallet.
4. The balance of the pot before and after, and the share of it that was paid.
5. What it was for: the purpose, its source, the day it was read, who checked it, and the note copied exactly. A confirmed Catalyst transfer also links to its funds and to the entities funded in them, as on [the page](#transfers-and-catalyst-funds).
6. Who approved it: every key that signed, one line each. A holder is named only with a public source. Otherwise the line reads "Holder not confirmed".
7. Transactions, 25 at a time, with the date, the number of certificates, an explorer link and the part of the amount that belongs to this withdrawal. These parts add up to the amount paid. When a transaction holds another withdrawal too, a line says so and links to it.

[`MirWithdrawalDetails`](../../frontend/src/components/budget/MirWithdrawalDetails.tsx) builds this page (#937). "What it was for" and "Who approved it" stand side by side on a wide screen. The title and description of the page name the amount, the pot, the epoch and the approval, and its preview image is the withdrawal card in [OG images](../og-images.md). As for every record without a discussion of its own, there are no comments.

The facts of each withdrawal are in [the record of #934](../implementation/934-mir-withdrawal-details.md). A fact that #934 could not find reads "Not on record". It is never zero and never left out without a word.

## Stored and live data

| Where | Amounts, dates and transactions | Labels |
| --- | --- | --- |
| Page, chart, public API, agent tools, wallet page | From the gateway, at request time. 503 when it cannot answer | From the label table (#924) |
| Group and page of a withdrawal | From the `mirWithdrawal` record (#935) | From the same label table |

The record is a dated research file that a person reviews, like the Amaru agreements. It is not a sync: the history is closed and no job updates it. The lists sort, search and export from records, so they need the amounts there. It says "Read from the chain on" with its date.

If the record and the gateway differ, the gateway is right. [The check of #935](#how-the-group-is-stored) compares every epoch with `legacyTreasuryRewards`, and #932 compares all totals before launch. The label table has no amounts at all.

[Chain data is read, not synced](remove-chain-sync.md) allows stored chain data for the treasury contracts only, and says that nothing else may use that exception. The record is the second exception. #935 adds it to that document and to `CLAUDE.md`, and must not be merged before decision 3 is approved.

### The label table

`treasury_payment_labels` (#924) has one row for each entry in each file that names it.

| Column | What it holds |
| --- | --- |
| `network`, `entry_id` | The payment. `pot`, `epoch` and `kind` are worked out from the ID, so they cannot disagree with it |
| `purpose`, `catalyst_funds`, `entity_id` | What it was for. A row without a purpose names no fund and no entity |
| `sources`, `read_on` | Each source link with what it supports, and the day it was read |
| `reviewer`, `reviewed_on`, `confirmed` | Who checked it and when. `confirmed` is true only with a reviewer, and the table refuses a reviewer without a source, and a source without an https link and what it supports |
| `file`, `loaded_at` | The dated file that the row came from |

- **Correct or confirm a label** with a new dated file in `backend/src/treasury-matches/data/` and a migration that calls `loadPaymentLabels`. The file lists only the entries that change. A file that was already loaded cannot change: loading it again adds nothing, and loading it with other content fails. A test holds the hash of the first file, because an edit to it would never reach a database that has already loaded it.
- **History:** rows are never changed or removed. The newest row of an entry is its label, so a later file can also take a review back.
- **Reading:** `readPaymentLabels` takes the entry IDs that the gateway returned. It returns confirmed labels only. It logs a label for any other payment and leaves it out.
- **October 2021** has sources and no purpose. Its report link is returned once a reviewer has checked it, like any other label.
- An open question stays in the file and is not stored.

### The gateway route

infrastructure #135 did not name its route or fields, so #925 reads this shape. #135 has to return it, or #925 has to change.

`GET /api/v2/governance/treasury/mir-batches`, in the standard envelope with `history: "verified"`. `data` has every batch in one answer, without pages, and is an empty list on a network without such payments. Amounts are lovelace in text.

| Field | What it holds |
| --- | --- |
| `epoch`, `pot` | The batch. `pot` is `treasury` or `reserves` |
| `certified`, `paid`, `recipients` | The whole batch. We do not read `certified` yet |
| `large_payments` | Each payment of one million ada or more: `stake_address`, `amount` and `transactions` |
| `small_payments` | All other payments together: `recipients`, `amount` and `transactions`, or `null` when there are none. No addresses |

A transaction is `{ "tx_hash", "at" }`, with the time in UTC. It is in both parts when it holds both kinds of payment. `large_payments` and `small_payments` must add up to `paid` and `recipients`. If they do not, or a batch comes twice, we refuse the whole answer. On Mainnet we also refuse an answer that has no batch from one of the pots, because an empty pot would show as zero.

### Our API route

`GET /analytics/treasury-before-governance` (#925) takes no parameters. It returns `source`, `treasury` and `reserves`. `source` has the time and epoch of the newest block the gateway had read. Each pot has its `paid`, its number of `payments` and its `entries`, newest first. No field has the sum of the pots.

- An entry has `id`, `epoch`, `kind`, `test`, `firstPaidAt`, `lastPaidAt`, `paid`, `recipients`, `wallets` and `transactions`. The first and last date are those of its transactions.
- `wallets` is filled only for the nine transfers and October 2021. Other addresses are dropped before the answer is cached.
- `purposeConfirmed`, `purpose`, `catalystFunds`, `entity`, `sources` and `sourcesReadOn` come from a confirmed label. Without one they are `false`, `null` or empty. October 2021 has `sources` and no purpose once its label is checked. The name of the reviewer is not sent.
- The test of epoch 297 has `test: true` and is not in `paid` or `payments`.
- An answer of the gateway is kept for one hour, because this history is closed. Labels are read on every request. A failure of the gateway gives 503 and is not kept, by us or by a browser.

### The public API and the agent tool

`GET /v1/treasury/before-governance` and the agent tool `get_early_treasury_payments` (#931) use the reader of the route above, so the totals are the same everywhere. Both descriptions say that these are not governance withdrawals, and that the two pots must not be added together.

- **`/v1`** gives both groups with every entry and transaction. It has no wallet at all, not even those of the nine transfers and October 2021, because [no stake address leaves `/v1`](901-public-api-contract.md#stake-addresses). `payments` is the number of recipients of an entry.
- **The tool** gives both totals and five entries of one pot, or one entry with its sources. It names no wallet either.
- The database role of the public pods could already read `treasury_payment_labels`, for the list of MIR withdrawals (#935). #931 gives it nothing new.
- `freshness` on `/v1` is that of the gateway's answer, which can be kept for an hour, and not of the newest block.
- Both answer as the site does when the gateway fails: 503 on `/v1`, and an error from the tool.

### The payments of one address

`GET /voters/:stakeKey/payments-before-governance` (#929) returns `source` and `payments`, newest first, for one stake address of the network. It takes bech32, or the hex that a wallet reports. Anything else is a 400.

- It reads `GET /api/v2/governance/stake/{stake_address}/mir-payments` (infrastructure #135), which has one item for each epoch and pot with `epoch`, `pot`, `certified`, `paid` and `transactions`. We do not read `certified`.
- A payment has the `id` of its entry, `pot`, `epoch`, `test`, `firstPaidAt`, `lastPaidAt` and `paid`, and the same label fields as an entry. The ID follows the rules of [What one entry is](#what-one-entry-is): a treasury payment of one million ada or more belongs to the transfer of its epoch, and a smaller one to the round.
- There is no total, and no way to list or search addresses. An address without payments has an empty list.
- The answer of the gateway is kept for five minutes, as for every other read of one address. It does not name the address. A failure gives 503 and is not kept.

The overview of a stake address shows the list under its delegation history, as "Payments before governance". While it loads, and when the list is empty, nothing shows. When the gateway cannot answer, the section has an error with "Try again", because we do not know whether the address was paid. The Impact tab does not read these payments.

### Transfers and Catalyst funds

`GET /analytics/treasury-before-governance/catalyst-transfers` (#928) returns `transfers` and `funds`. It is small, so that a page with one Catalyst award does not load every entry.

- A transfer is a treasury entry of the kind transfer whose confirmed label names at least one fund. It has `id`, `firstPaidAt`, `paid`, `transactions` and `funds`. `paid` is the whole transfer.
- Rounds and reserve entries are left out, although a label can name a fund for them. They paid voters, not the projects of that fund.
- A fund has its number and its `entities`: those with a funded proposal in the [saved Catalyst proposals](914-saved-catalyst-awards.md), by name.
- A failure of the gateway gives 503, as above.

Where it shows:

- **Catalyst panel** (profile, governance action and voting center): "Where the money came from" lists each fund that funded one of the proposals, with the whole amount, the date and the transaction. A transfer for two funds is on both lines, each naming the other. A note says that the amount is not what the entity received and is in no total. Without a confirmed transfer, or when the request fails, the list is not there and the rest of the panel is the same.
- **Our page**: a confirmed transfer links to each of its funds on `projectcatalyst.io`, and a button for each fund lists the entities funded in it. If the entities cannot be read, only the fund links show.
- **Page of a withdrawal** (#937): the same links and buttons, under "What it was for".

### Activity history, Learn and search

#930 builds these.

**Activity history.** The unfiltered Pulse feed has ten more items of the kind `treasury_before_governance`, on Mainnet only. Their contract is R17 of the [feed](site-wide-activity.md).

- Each large treasury transfer, on the date of its transaction. It has the badge "Payment before governance", the amount, the approval line, and links to its withdrawal page and its transaction. Its title is the confirmed purpose, or "Treasury transfer, epoch 374" with the badge "Purpose not confirmed".
- The end of MIR certificates, at the Chang upgrade: the start of epoch 507, 1 September 2024 at 21:44:51 UTC. It is no payment, so it has no such badge. It comes from the epoch calendar, so it also shows when the gateway cannot answer.
- Small payments and reserve payments are left out. The notes on how to read Pulse say that small payments are not listed, because the feed also says "No activity" between two epochs that it has items for.
- The transfers are older than every vote, so they are never on the home page and never arrive as new. Nothing that sends notifications reads this feed.
- The newest page uses what is already in memory and starts the read for later pages, so it never waits for the gateway. An older page waits for the first read after a start of the API, and for no later one. If the gateway fails, the feed is served without the transfers, or with those of the last good read, and asks again after a minute.
- Agents get them from `get_activity` with the kind `before_governance`.

**Learn.** The page of CIP-1694 has the section "How treasury payments are approved", with the rules before and since the CIP and a link to the page of these payments. It also shows when the text of the CIP cannot be loaded.

**Search.** The site search has the group "Pages", with this page in it. It is found in the browser, without a request, by its title, by "MIR", "genesis keys" and "Catalyst treasury" in every language, and by the local words for them. Each word of a query has to start a word of that text, so "Amir" does not find it. Japanese and Chinese words are found anywhere in the text, also when typed against a Latin word without a space, as in "MIR证书". The group is not there when nothing matches.

## Boards

In Penpot, [1694.io — 45 Treasury before governance](https://penpot.2lovelaces.io/?screen=workspace&team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=e71c201e-cb2c-8162-8009-2de8d30da932). Amounts, dates and transactions are real. A value written with the letter n is not known yet, and the signer lines only show the layout. [About these boards](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=8174f4ab-c67b-5b44-91d9-34dcd2c05066&section=interactions&frame-id=9a16978b-1659-5577-88d2-38331e1ee9ba) has the details.

| Board | Shows | Desktop, 1440 px | Phone, 375 px |
| --- | --- | --- | --- |
| Page | Confirmed, unconfirmed and reserve payments | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=58b304b7-87e2-52bb-894c-5e92e58a0ade), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=3199c345-0868-5bb5-a703-6e035b997bd8) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=ce387911-2537-52cd-8816-19acb34007c9), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=8b6bfdca-b31e-5b94-b181-9203303ad2aa) |
| Page: loading | Loading | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=e8b19ed1-c792-5d92-985b-4553c811d648), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=a876fafc-3c37-5877-b786-244e9d68a565) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=8991f77f-9489-574c-b0fb-6ff49127ac17), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=3e463242-2cdc-5a2c-9777-712168e15451) |
| Page: gateway unavailable | Gateway failure | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=e0cb72cc-a735-5d4c-b18a-c3aa3d2a3422), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=18d246ab-d706-52c4-b6a0-a7ec761c5461) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=669284b3-b3be-5f23-b668-81a8c69d0ff8), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=e71c201e-cb2c-8162-8009-2de8d30da933&section=interactions&frame-id=e59556e9-3c59-568b-89d2-0fd919a901af) |
| Chart: Out | Both series and the sentence | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=9e8eca38-8407-53cd-997a-1f81cb1387e7&section=interactions&frame-id=dcdbc86c-a97d-5e56-8f65-ba31dc86770f), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=9e8eca38-8407-53cd-997a-1f81cb1387e7&section=interactions&frame-id=04a7ada7-3313-586d-86a8-2f211b0e2e06) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=9e8eca38-8407-53cd-997a-1f81cb1387e7&section=interactions&frame-id=37e8488e-48be-5d20-911d-3a530145ffd7), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=9e8eca38-8407-53cd-997a-1f81cb1387e7&section=interactions&frame-id=4399981c-7e0d-59b1-927c-2df3748db56c) |
| Group | Cycle 2022, and a reserve card | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=eb398418-b50b-5311-9600-1fdd5fbe1aab), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=2d49534b-2781-5149-b836-af8f4d20adf2) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=f2d8b6c7-04d6-5e7e-a431-3e7f9c764678), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=ffe0d69c-2ab4-523f-8e1e-a2c2a202c3cf) |
| Withdrawal: confirmed transfer | Page of one withdrawal | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=343cea60-adab-5971-bae9-019a01fff52b), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=e60fcf41-1237-538c-9cac-e433ab897466) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=bd5b5c0b-9224-5278-b61d-aceb09aa1112), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=419f347d-aefc-53b0-9531-4a5d60b46fe3) |
| Withdrawal: unconfirmed small payments | Page of one withdrawal | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=16d626d8-25c7-5a57-be77-ebd37de614a3), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=22af013f-6808-5b0b-851d-f71bfb4c6388) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=8a6b5e98-55cc-5e72-841b-0e3470899ad0), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=8e67d36f-a31f-5380-82e3-34754b43ddc0) |
| Withdrawal: reserves | Page of one withdrawal | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=a2cc762a-a1e7-56c5-b572-e905e7a8245a), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=d2a6bca6-7fbd-50e0-8391-d92c65c74213) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=4c6524fd-72f5-5108-8c42-aa9ea0e57195), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2de8d30da932&page-id=5abdcb3d-42df-50d2-ba6d-c8d6a88cc3f0&section=interactions&frame-id=b1366bdd-fc6a-5281-9db2-99263ad56eeb) |

The boards have a plain header. The real page uses the site's shared header and footer. The certified, balance and signer facts wait for #934. Where a board shows less than this text, the text is right: the withdrawal boards leave out who checked the purpose, the share of the balance, the number of certificates and the Catalyst links, and the chart boards leave out the income part of the sentence.

## Test cases

| Test | Requirement | Case | Ticket |
| --- | --- | --- | --- |
| T1 | R1 | "Withdrawn in the period", "Withdrawals enacted" and every DRep figure are equal before and after | #926, #935 |
| T2 | R2 | The API returns two groups with a total each, and no field or export has their sum | #925, #931, #936 |
| T3 | R3 | October 2021 shows 318,199,980 ada, 23 October 2021, its transaction, the report link and who commissioned it, and no badge or purpose text of ours | #927, #937 |
| T4 | R4, R12 | No address of a small recipient, or of a reserve recipient outside epoch 298, is in a page, a reply, a CSV or a saved file | #925, #927, #931, #934, #936, #937 |
| T5 | R5 | The label table has no column for an amount or a recipient | #924 |
| T6 | R6 | The gateway's batches give 17 treasury entries and five reserve entries. Epochs 278, 341 and 374 give two each | #925, #935 |
| T7 | R6 | The treasury entries add up to 302,274,674,814,947 lovelace and 121,598 payments, and the transfers to 290,742,586,575,824 | #925, #934, #935 |
| T8 | R7 | Transaction `67b355dc…` is in both entries of epoch 278, with 5,368,552 ada in one and its small payments in the other. No payment is counted twice | #925, #934, #937 |
| T9 | R8 | An entry with a payment that was certified and not made shows both amounts and the reason | #937 |
| T10 | R9 | The test of epoch 297 is listed and changes no total and no count | #925, #935, #936 |
| T11 | R10 | A confirmed label without a source, a date or a reviewer is refused | #924 |
| T12 | R11 | An entry without a label, and one with an unconfirmed label, both read "Purpose not confirmed". The reply does not have the unconfirmed text | #925, #927, #936 |
| T13 | R13 | Both tables are newest first, and each has its own total | #927 |
| T14 | R14, R15 | Epoch 495 draws 102,140,000 ada before governance and no withdrawal. Epochs 440 to 630 name both amounts. The income part of the sentence is unchanged, and a period with only withdrawals names only those | #926 |
| T15 | R14, R24 | The two series can be told apart in greyscale, in both themes | #926 |
| T16 | R16 | The gateway fails: 503, nothing cached, the error with "Try again", and no amount or zero on the page | #925, #927 |
| T17 | R17 | Preview returns two empty groups, and the page shows the one line | #925, #927 |
| T18 | R18 | The yearly cycles have 7, 6, 2 and 2 withdrawals and the totals above. The reserves are in no group total | #935, #936 |
| T19 | R19, R20 | A record with a vote, a proposer or a requested amount is refused. No page, card or reply shows an empty part for one, or "not published" | #935, #936, #937 |
| T20 | R21 | The totals of every entity, of the directory and of all programs are equal before and after the migration | #935 |
| T21 | R22 | A transfer, a round, a reserve payment, an unconfirmed purpose and a missing signer each show the facts above. The transaction parts add up to the amount paid, also in epoch 285, where addresses were certified twice | #934, #937 |
| T22 | R23 | Search finds a withdrawal by purpose and by transaction. No notification is created | #936 |
| T23 | R24 | The accessibility run, a keyboard and a screen reader at 375 px, in both themes, and every language without missing text | #927, #932, #936, #937 |
| T24 | R25 | A Catalyst award shows its transfer when the label is confirmed and nothing when it is not. A transfer for two funds shows on both, unsplit, and entity totals do not change | #928 |
| T25 | R12, R26 | An address with two payments shows both as payments, newest first, and its impact figures do not change. One without shows no section | #929 |
| T26 | R27 | Each of the nine transfers is in the activity history once, on its own date, and no small payment is. Search finds the page by "MIR" and "genesis keys" | #930 |

## Changes to later tickets

- **infrastructure #135**: return the transactions, amount and recipients of the small payments apart from the large ones, in the shape of [the gateway route](#the-gateway-route).
- **#924**: the key of a label is the entry ID, not an epoch, pot and transaction. A label is confirmed only when `checkedBy` and `checkedAt` are filled in; `sourced` in the file of #923 is not enough. `openQuestion` is not loaded.
- **#925**: make entries from batches, drop the wallets of reserve payments outside epoch 298, and never send unconfirmed text.
- **#934**: "every transaction belongs to one withdrawal only" becomes "every payment". In epoch 278 a transaction belongs to two. Tie each payment to its certificates.
- **#935**: the new values `genesis-keys` and `not applicable`, the change to `requestedFigure`, and the second exception in `remove-chain-sync.md`.
- **#937**: the order of the facts is the one in [Page of a withdrawal](#page-of-a-withdrawal).

These tickets were not edited.

## Decisions to confirm

1. **The names**: "Treasury payments before governance" for the page and "MIR withdrawals" for the group.
2. **The address**: `/analytics/treasury-before-governance`.
3. **A frozen copy of the amounts for the group.** #922 says that only labels and sources are stored, and #935 stores amounts too. This spec keeps the copy for the group and its withdrawal pages only. Everything else reads the gateway. It needs a second exception to the rule in [remove-chain-sync.md](remove-chain-sync.md), which today says that nothing else may store chain data.
4. **A note in the transaction counts as a source.** That confirms Project Catalyst for four of the nine transfers.
5. **No purpose text for October 2021**, only the report and the note.
