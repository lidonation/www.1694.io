# On-chain treasury tracking (#864)

The rules for what counts as received, paid, returned and held in Cardano treasury contracts. #865 to #877 build on them.

It replaces decision 34 of [spec 09](ui-ux/09-budget-proposals.md) (a third-party API first, our own reader later):

- **Every amount, state and date comes from the chain.**
- **Sundae supplies links, project text and evidence, and one comparison a day.** Nothing read from Sundae changes an amount, a state or a date.
- **A person confirms which project belongs to which governance action.** The chain does not say.

Evidence: the [treasury distribution research](https://qm.2lovelaces.io/files/9520e6005c364f42bf3935e421f291a6) of 27 December 2026, and the contract source at [`21276eb`](https://github.com/SundaeSwap-finance/treasury-contracts/tree/21276ebbdb799aef72c723ec11fed0b23732d1d8).

## Requirements

| ID  | Requirement                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Amounts come from transaction inputs, outputs, withdrawals, donations and contract datums. The label 1694 note supplies names and reasons only |
| R2  | Every change in a contract's holdings is exactly one of the [movements](#movements) below                                                      |
| R3  | "Sent out directly" is never called paid, spent or distributed, and is its own figure everywhere                                               |
| R4  | Tracking stops when money leaves a tracked contract                                                                                            |
| R5  | Each asset is kept apart, in its smallest unit. Nothing is converted between assets                                                            |
| R6  | A figure is shown only while its contract [balances](#balance-check)                                                                           |
| R7  | A missing figure reads "Not available" with a reason. It is never zero, empty or left out                                                      |
| R8  | Every figure carries the time and block it was read at, and says when it is stale                                                              |
| R9  | A rollback removes what it undid, and running the job again changes nothing                                                                    |
| R10 | All background work runs as queue jobs in `queue-backend`. Nothing starts its own timer, and the API only reads saved results                  |

## What is tracked

An **instance** is one deployment of the contracts. It has a **treasury contract**, which holds the money, and usually a **vendor contract**, which holds money set aside for projects. Its ID is the policy ID of its `REGISTRY` token, whose inline datum holds both script hashes. A vendor hash of all zeros means there is no vendor contract.

- An instance is tracked when its treasury script hash received an enacted treasury withdrawal. A note alone proves nothing, because anyone can post one (#867).
- Read a contract by its **payment credential**, not by one address. The contracts accept money at an address with a different stake part.
- A withdrawal to a script that matches no known instance is recorded as an **unknown contract** for review.
- A withdrawal to an ordinary wallet has no contract to read. On 27 December 2026 these were Orion Fund and Eternl.

### Finding contracts

Built in #867, as the first step of the 15-minute job.

1. List every enacted withdrawal. Keep the receiving addresses that are scripts.
2. If all of them are tracked already, stop. That is the usual run, and it costs one read.
3. Read the code of each script that is not tracked yet.
4. Read the notes under label 1694, newest first. Keep every instance ID that is built into one of those scripts. Every event counts, because the five Amaru 2026 contracts never posted `publish`.
5. For each ID kept, find the single output that holds its `REGISTRY` token and read the two script hashes in its datum. Accept the instance when the script behind its treasury hash is one of those in step 3 and contains the ID.
6. When every note has been checked, record the scripts still without an instance as unknown.

Checking the script first keeps the cost down. Anyone can post a note, and an ID that is in no funded script costs no further read. While a contract stays unknown, each run reads the withdrawals, that contract's code and the notes, and nothing else.

The script test also stops a forgery. Anyone can mint a token called `REGISTRY` whose datum names a funded treasury contract beside a vendor contract of their own. They cannot change the funded contract's script, and the ID of its real registry is built into that script. All 15 funded contracts pass.

- **The contract's name** comes from the `publish` note on the transaction that holds the registry, and from no other note. Without one the name is empty, as it is for the five Amaru 2026 contracts.
- **A contract stays unknown** while no note names it, or while the chain has never seen its script. It is checked again on every run.
- **A tracked contract is never changed or removed** by this step.
- **A failed read** leaves the contracts already found in place, records nothing as unknown and fails the job.

### Where tracking stops

We follow money until it leaves a tracked contract. We name the address it went to and stop there.

- We do not say what a recipient did next, even when an explorer shows it.
- We do not pair money sent out with money that comes back later, even when a note says it was a swap.
- A return made from an ordinary wallet is not counted as a return from the contract.

## Movements

For each instance and asset, work out two changes, each as outputs minus inputs: what the two contracts hold together, and the total of the milestones in the vendor datums. Leave out reference inputs and collateral. A transaction that failed its scripts (`valid_contract: false`) moves its collateral and nothing else.

### Between a contract and the outside

| Movement                | Rule                                                                                                                          | Reader sees                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `withdrawal`            | The transaction withdraws from the treasury contract's own reward account                                                     | Received from the Cardano treasury  |
| `other_in`              | Any other increase in what the instance holds: swap proceeds, a donation, or ada added to meet the minimum for an output      | Other money in                      |
| `paid`                  | The total of the project milestones that leave the datum in a vendor `Withdraw`                                               | Paid to vendors                     |
| `returned`              | The transaction spends from a treasury contract and has a treasury donation. The amount is the donation, up to the decrease   | Returned to the Cardano treasury    |
| `moved_out`, `moved_in` | One tracked instance decreases and another increases, in the same transaction and asset. The amount is the smaller of the two | Moved to, or from, another contract |
| `deposit_out`           | Money leaves a vendor output that [belongs to no project](#details-that-decide-an-amount)                                     | Deposit taken back out              |
| `sent_out`              | Any other decrease in what the instance holds. Only a treasury `Disburse` can cause one                                       | Sent out directly                   |

The counterparty of `paid`, `sent_out` and `deposit_out` is each address outside the tracked contracts that gained the asset, and of `other_in` each one that lost it. The network fee comes out of the largest share. The counterparty is empty when no outside address gained or lost that asset, for example when a payout came with extra ada.

### Inside one instance

These do not change what the instance holds.

| Movement    | Rule                                                                                                          | Reader sees                     |
| ----------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `funded`    | The total of the milestones that join the datum in a `Fund`, or the rise in the milestone total in a `Modify` | Set aside for projects          |
| `cancelled` | The drop in the milestone total in a `Modify` or `SweepVendor`, less anything paid                            | Cancelled, back in the contract |

`cancelled` is not `returned`. The money is still in the instance until a later transaction donates it to the Cardano treasury.

### Events that move no money

`paused` and `resumed` (`Adjudicate`), `changed` (`Modify`), `evidence` (a vendor `Withdraw` that pays nothing) and `reorganized` (`Reorganize`, or `Malformed`). They are stored with their transaction and date. A pause or resume also stores the amount of the milestones it is about, by asset (#876), and no figure adds that up. A small ada top-up in one of these is `other_in`.

### Details that decide an amount

1. **Read milestone amounts from the datums.** Take `funded`, `cancelled` and `paid` from the milestones, not from the net change of an address. Wallets add small amounts of ada so that outputs meet their minimum, and net changes hide it.
2. **Then explain the change in what the instance holds.** Start from that change, add back `paid` and `deposit_out`, and take off `withdrawal`. If it is a decrease, take out `returned`, then `moved_out`. What is left is `sent_out`. If it is an increase, take out `moved_in`. What is left is `other_in`. Top-ups land in `other_in`.
3. **A project change can also pay.** The contract lets a vendor take matured milestones during `Modify`. Count what leaves both contracts as `paid`, and only when it equals the total of a set of matured, active milestones that left the datum. A milestone is matured when its date is before the start of the transaction's validity range, which is what the contract tests. Otherwise the instance fails its [balance check](#balance-check) and a person looks at it.
4. **One transaction can swap.** Ada leaving and a stablecoin arriving together is `sent_out` in ada and `other_in` in the stablecoin.
5. **The redeemer decides the action, never the note.** Of 256 real payouts, three carry a `complete` note instead of `withdraw`, and one has no note.
6. **Only `Fund` starts a project.** Anyone can send money to the vendor contract with a valid datum that names themselves as the vendor, then withdraw it. A vendor output belongs to a project only when a `Fund` created it, or when the transaction that created it spent an output of that project. Each vendor action except `Malformed` spends one vendor output, so this is never ambiguous. One exception: a `Withdraw` that takes the whole value of its vendor output ends that output, and the contract does not check any new vendor output beside it. That new output belongs to no project. Money in any other vendor output, with or without a readable datum, is held and belongs to no project. It arrives as `other_in`, its milestones are ignored, and it leaves as `deposit_out`, never as `paid` or `sent_out`.

### Total received

- **Per instance:** `withdrawal`, `other_in` and `moved_in` are shown as three figures.
- **Across instances:** the total received is the sum of `withdrawal` only. `moved_out` and `moved_in` cancel out. `other_in` is shown beside the total and never added to it, because swap proceeds are the same money in another asset.
- **Not collected yet:** money that is enacted but still in the contract's reward account is "Approved, not yet in the contract". It is not received and not held.

## Projects and milestones

A **project** starts at each vendor output that a `Fund` transaction creates. The output is its permanent key. The project ID in the note is a label used for matching and links.

A **milestone** is a payout in the vendor datum. It has an amount, an asset, a date from which it can be claimed, and `Active` or `Paused`. Its key is the project plus its **position**, counted from 1. One milestone can pay in two assets at once, as Intersect 2026 and Blink Labs do, so it has a row for each asset.

- Positions are given once, in datum order, and never reused. Later datums drop paid milestones, so an index in the current datum is not a position.
- After each transaction, match new payouts to old ones by date, amount and status, then by date and amount, both in datum order. A match keeps its position. An unmatched new payout takes the next position.
- Never match by label. `ER-0004a-25` uses `m-8`, `m-11` and `m-12` twice.
- A label comes from the note of the `Fund` or `Modify` that added the milestone, by its place in the datum. It is empty when the note lists another number of milestones.
- If a change splits a project over several outputs, all of them stay the same project.

| State       | Rule                                                                             | Counted in                                                                            |
| ----------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `scheduled` | In the datum, `Active`. Once its date has passed, the page adds "Ready to claim" | Scheduled                                                                             |
| `paused`    | In the datum, `Paused`                                                           | Paused                                                                                |
| `paid`      | Left the datum in a vendor `Withdraw`, or under detail 3                         | Paid                                                                                  |
| `cancelled` | Left the datum, was not paid, and the transaction added no milestone             | Cancelled                                                                             |
| `replaced`  | Left the datum, was not paid, and the transaction added milestones               | Nothing. Its money is in the new milestones, or in the project's `cancelled` movement |

For each project and asset, `funded = paid + cancelled + scheduled + paused`, to the last unit. The [balance check](#balance-check) tests this. `cancelled` in that sum is the movement, not the sum of milestone rows.

The API gives each milestone its position, asset, amount, state, dates and transaction, and tells milestones apart by position and asset ([`contractSnapshotSchema`](../../backend/src/actions-proposals/proposal-detail.contract.ts), #870).

Progress on a contract that pays in a stablecoin is milestones completed, as spec 09 section 8.4 already says. `replaced` and `cancelled` milestones are not in that count.

## Real cases

All on Mainnet. Classify each from the rules above.

| Case                                 | Transaction                                                                                                                          | What the chain shows                                                                           | Result                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Vendor payout                        | [`a58458cd…`](https://cardanoscan.io/transaction/a58458cd9b25c1be615150d7057a70ffa0d46bb5a962bc1d3d12a14c006ea1f1), 8 December 2025  | Vendor `Withdraw`. Three milestones leave the Intersect 2025 vendor contract                   | `paid` ₳190,000                                                   |
| Return                               | [`ce63f0c1…`](https://cardanoscan.io/transaction/ce63f0c11391080ea89d50f84bd27f13ce56a591ea0cbb6b89ed097e3a4419d4), 6 November 2026  | `SweepTreasury` with a donation of ₳21,000,000                                                 | `returned` ₳21,000,000                                            |
| Move between the Intersect contracts | [`e480bc3b…`](https://cardanoscan.io/transaction/e480bc3bcf7dd947458bda430b1fac49ecc19f3fc0721d1edb6be22f8df5d586), 3 September 2026 | `Disburse`. Intersect 2025 decreases and Intersect 2026 increases                              | `moved_out` and `moved_in` ₳3,303,750. Not received again         |
| Swap, two steps                      | [`03ad9a00…`](https://cardanoscan.io/transaction/03ad9a0043afc133ccb5cd1f031ba24b29b5dc8fb1a9d8c0584fd8b7ddc94e0e), 15 October 2025  | `Disburse` to two exchange addresses                                                           | `sent_out` ₳10,500,000. Stablecoins arriving later are `other_in` |
| Swap, one step                       | [`4db50281…`](https://cardanoscan.io/transaction/4db5028135ac5c0bbb87eff11b6a52f1a7bc81c332af45e31eccba354eb9f8e3), 16 December 2026 | `Disburse`. Ada leaves an Amaru contract and USDM arrives                                      | `sent_out` ₳697,975.41886 and `other_in` 81,123.123485 USDM       |
| Project change                       | [`c82a652e…`](https://cardanoscan.io/transaction/c82a652e81ead02a6d35da1c633fd66e8585d355d2617053059b0e6207952b3a), 2 July 2026      | `Modify`. Four milestones leave the datum and four join it. The contract holds the same amount | `changed`, no money moved, four milestones `replaced`             |
| Cancellation                         | [`b98aff06…`](https://cardanoscan.io/transaction/b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff), 7 July 2026      | `Modify`. Nine milestones leave. The money goes to the treasury contract                       | `cancelled` ₳60,000                                               |

## Data model

Table names are proposals. Every table has a `network`. Amounts are integers in the smallest unit, in a `numeric` column and a string in JSON.

| Table                        | Key                                                          | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `treasury_contract`          | treasury script hash                                         | Built in #867: instance ID (empty while the contract is unknown), vendor script hash, label, transaction and block of its registry, the first action that paid it. Added in #868: block and time of the last complete read. Added in #869: amount held per asset (`held`) and amount still in the reward account (`uncollected`), when the balance check failed (`unbalanced_since`) and why (`balance_problem`), and whether the last alert said so. Block, time and amounts are those of the last read that balanced |
| `treasury_transaction`       | instance ID, transaction hash                                | Block hash, height and time, position in the block, start of the validity range, redeemer actions, the inputs, outputs, withdrawals, donation and datums that the rules use, and the note as published                                                                                                                                                                                                                                                                                                                 |
| `treasury_contract_movement` | transaction, instance ID, kind, asset, counterparty, project | Amount. The counterparty is an address or an instance. The project is empty for movements that have none                                                                                                                                                                                                                                                                                                                                                                                                               |
| `treasury_project`           | instance ID, funding output                                  | Project ID, title and vendor name from the note, and whether it is a test                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `treasury_milestone`         | project, position, asset                                     | Label, amount, claim date, state, and the transaction that last changed it                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `treasury_action_matches`    | action, instance ID, project ID                              | Built in #866. Tracking, vendor entity, evidence, reviewer and date. The vendor has its own evidence, reviewer and date (#940). See [the spec](866-treasury-action-matches.md)                                                                                                                                                                                                                                                                                                                                         |

- **Movements, projects and milestones are derived.** They are rebuilt from `treasury_transaction`, so a corrected rule or a newly found contract fixes history without reading the chain again. Money sent to a contract we did not know becomes `moved_out` once we do.
- **Empty key parts** count as equal in the unique index, so a rebuild cannot store a row twice. PostgreSQL treats them as different unless told `NULLS NOT DISTINCT`.
- **Matches are written by people.** A rebuild never touches them. A match names the project by its instance and project ID, which no two projects in an instance shared on 27 December 2026. #868 resolves them to the funding output.
- **Match types** are `project`, `contract` (no vendor project to point at) and `wallet`. An enacted withdrawal has one type. It has several rows when it paid several projects or, as Amaru did, several contracts.
- One action can fund several projects, and one project can cover several actions. Show amounts per project. Never divide a project between actions, and count it once in a total.
- **Test projects** are left out of lists. Their money stays in contract totals, or the contract would not balance.
- **Sundae's data** has its own tables, `treasury_sundae_*`. Nothing above refers to them. See [Sundae's site](#sundaes-site).

### Storing chain data

[Remove chain sync](remove-chain-sync.md) says chain data is never stored in the app database. These tables are the one exception, for three reasons:

- A contract's figures need its whole history. On 27 December 2026 that was 1,371 transactions, with up to four reads each.
- The balance check compares our stored record with the chain. It needs both.
- When the gateway is down, readers keep the last good figures with their date.

The exception covers these tables only. `queue-backend` writes the chain tables, and the API only reads them.

## Reading and rollbacks

One queue job in `queue-backend` runs every 15 minutes. It finds new contracts (#867), reads transactions (#868), then checks balances and sends alerts (#869). The daily [Sundae comparison](#sundaes-site) is a second queue job (#874). Both are listed in [recurring jobs](../recurring-jobs.md).

1. Read the tip. If it is below the last tip we read or the newest transaction we stored, or the gateway calls itself stale, change nothing and end the run.
2. Look for new contracts in the enacted withdrawals. If this step fails, go on with the known contracts and report the failure.
3. For each instance, list transactions from 2,160 blocks before the last tip it was read at. A new instance is listed from its first transaction. 2,160 blocks is Cardano's security parameter, the furthest a node can roll back.
4. Fetch new transactions, and those whose block height or time changed.
5. Work out the new derived rows, read what is held and what is in the reward account, and run the [balance check](#balance-check). Nothing is saved yet.
6. In one database transaction per instance, remove stored transactions in that range that are no longer listed, add the new ones, replace the derived rows, and save the amounts held, the check result and the tip from step 1.

Built in #868 and #869. Contracts read before the balance check existed count as not read until their first check passes.

- A transaction that is missing from the list is removed only when the chain no longer has it. A list can lag behind the chain.
- Every output that a contract spent must come from a stored transaction. With a gap in what was just read, that instance saves nothing. A gap in rows saved earlier means that a stored transaction was lost, which is a failed balance check.
- While a balance check is failing, each run lists the instance from its first transaction instead of the last 2,160 blocks. A lost transaction of any age is then read again, and the check recovers by itself.
- The first read of a contract can take thousands of requests. When it fails, the next run in the same process fetches only what is left.
- The provider behind the gateway takes 5 requests a second from everything on that network. The job sends at most 3. When it is throttled anyway, all its reads wait until the provider takes more and then ask again, up to three times. The first read of every contract takes about 30 minutes this way, and only one run is active at a time.
- A failed or incomplete page, or a check that could not be read, ends that instance's run with nothing saved. The last good figures stay whole, and never mix with rows that were not checked.
- When an instance is newly tracked, rebuild the derived rows of the others too. Money they sent to it becomes `moved_out`.
- One failed instance does not stop the others. Each has its own reading time.
- Readers see new transactions as soon as a run saves them. A rollback corrects them on the next run. No text calls a recent payment final.

## Balance check

For each instance and asset:

```text
withdrawal + other_in + moved_in = paid + sent_out + moved_out + deposit_out + returned + held
```

The rest of a change always lands in `other_in` or `sent_out`, so this equation finds missing transactions but not a wrong movement. An instance balances only when these hold too:

- For each project and asset, `funded = paid + cancelled + scheduled + paused`.
- Every `sent_out` and `moved_out` is in a transaction with a treasury `Disburse`.
- No project change is left unexplained by [detail 3](#details-that-decide-an-amount).

`held` is the sum of live unspent outputs at both contracts, read from the chain and not from our own total. After reading them, list the transactions of step 3 again. If the list changed in between, start again from step 3 of the run. After three tries keep the earlier reading, report the contract as not read, and try on the next run.

| Result            | Effect                                                                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Balances          | Figures are shown, and this becomes the last good reading                                                                                                                                                                            |
| Does not balance  | Every current figure of the instance is unavailable, and `unbalanced_since` is set. New transactions are saved, but the last good reading keeps its block, time and amounts. One alert is sent on failure and one on recovery (#869) |
| Could not be read | Not a failed check. The last good reading stays and becomes stale. If the check before it failed, the instance stays unavailable                                                                                                     |

Alerts are sent from the same job, to the channel in `BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL`. They reuse the Slack delivery of `BudgetSyncAlertService`, not its timer. An alert counts as sent only once Slack has taken it, so one that Slack refused, or that a restart cut short, is sent again on the next run. Without a webhook it is only logged. The [queue alerts](../queue-dashboard.md#alerts) cover a job that fails or stops running.

A total over several instances is unavailable while any of them is unavailable. It is never the sum of the rest.

## Sundae's site

Built in #874. The `treasury-sundae` job makes one request a day to `api.treasury.sundae.fi/graphql`, and up to two more when that fails. It runs only where the Mainnet contracts are tracked, and `queue.sundaeSyncEnabled: false` turns it off.

**A reading is kept whole or not at all.** The last good one stays when an answer has an error in it, is over 8 MB, has a shape or state we do not know, lists fewer projects than Sundae's own count, comes from an indexer that is behind the chain, or has no projects for a budget that had some.

**What is kept** for each project is its title, description, vendor and contract address, and for each milestone its text, evidence, approvals and pause reasons. Amounts and states are used for the comparison and are not stored with them. The text is written by vendors and administrators, so it is never trusted as HTML or as a link.

- A milestone's `number` is Sundae's own. After a contract change it can differ from our `position`, so compare the label and the claim date as well. On 28 December 2026 the number was another one for 39 of 385 paid milestones.
- Approvals name a key hash. Sundae gives no name with it.
- Sundae's `details` field is not asked for. On that day it failed on their side for many milestones.

**A link** to a project's page on Sundae is shown only when the last good reading lists that project in that budget. A project that Sundae removes loses its link and keeps its figures. Before the first reading no project has a link.

**The comparison** adds up what each side says a project was paid, for each asset. It does not compare transactions, because Sundae credits several payouts of an older project to its last one. Payouts of the last hour before our own reading are left out. A project that Sundae shows such a payout for waits for the next run as a whole, because its older payouts may carry the new date too. A contract that does not balance is not compared.

- Every difference is a row in `treasury_sundae_difference`, with both amounts and the dates it was first and last seen. It is closed when the two agree again.
- A new difference sends one Slack alert, to the same channel as the balance alerts. It is sent again only when the gap changes. While no Slack webhook is set, it is logged each day and stays due.
- A difference that a person has explained is listed with its exact gap and the reason in [`payout-comparison.ts`](../../queue-backend/src/treasury-sundae/payout-comparison.ts). It is recorded and sends no alert.

On 28 December 2026 the 70 projects agreed except for two. `ER-0004a-25` is ₳61,000 higher on Sundae, which counts the project change `c82a652e…` as a payout. `EX-000-02` is the ₳10 test deposit, and is reviewed.

## Freshness

- Every block of figures says "As of" with the date, time and time zone of the last run that succeeded and balanced.
- Figures are **stale** when that run is more than one hour old, which is four missed runs. A total is as old as its oldest part.
- This holds for open and closed cycles, because a contract keeps paying after its cycle closes. The hand-set flag for off-chain data in [spec 09 section 6.5](ui-ux/09-budget-proposals.md#65-when-a-cycles-data-is-called-stale) is unchanged.
- Stale figures stay visible, with a warning that they may be out of date.
- Milestone dates come from the block. Reading times are only for freshness.
- Evidence from Sundae has its own "From Sundae" date, and going stale there does not affect the figures.

## Page states

These are all the states. A page never invents another.

### Whole contract or project

| State                         | When                                           | Reader sees                                                                                                 |
| ----------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Current                       | Balanced within the last hour                  | Figures and "As of"                                                                                         |
| Stale                         | Last good reading is over an hour old          | The same figures, their date and a stale warning                                                            |
| Unavailable, does not balance | The last check failed                          | "Not available", the reason, and the date of the last good reading. Its figures are not shown as current    |
| Unavailable, not read yet     | No run has succeeded                           | "Not available" and "These figures have not been read from the chain yet"                                   |
| Tracking off                  | The job is not set up here                     | "Not available" and "Treasury tracking is not running on this site"                                         |
| Contract only                 | Matched to an instance with no vendor project  | Received, sent out, returned and held for the whole contract, labelled as the whole contract. No milestones |
| Ordinary wallet               | The withdrawal went to a wallet                | The amount and address, and "No milestones are published"                                                   |
| Unknown contract              | The receiving script matches no known instance | "Not available" and "We do not recognise this contract yet"                                                 |
| Not matched                   | No person has matched the action               | "Not available" and "This action has not been matched to a project"                                         |
| Not collected                 | Enacted, still in the reward account           | "Approved, not yet in the contract" and the amount                                                          |
| Loading, request failed       | As on every page                               | The page's skeleton, or an error with a retry                                                               |

A contract that is both stale and unbalanced is unavailable. A read figure of zero is shown as zero.

### One milestone

Scheduled, Ready to claim, Paused, Paid, Cancelled, Replaced. Paid, Cancelled and Replaced link to their transaction. "Matched by 1694.io" stays beside every link from an action to a project.

### Evidence from Sundae

Shown with its date, none published, or could not be read. The last two never hide a figure. "No evidence is required" is a fourth answer, for a milestone that Sundae marks so.

## What the API serves

Built in #870. The queue writes the tables and the API only reads them.

- One function, [`actionDistribution`](../../backend/src/treasury-contracts/action-distribution.ts), works out what an action paid. The proposal page, action page, proposal list and its CSV, entity totals and group pages all use it, so they cannot disagree.
- `distribution` on the proposal and action endpoints is the same block. `basis` and `reading.state` together name the [page state](#page-states). A figure that is missing has a `reason` and no amount.
- An action tracked at contract level gets `wholeContracts`: received, other money in, paid, sent out, moved, returned and held, for each asset. These are never the action's own figures.
- A project that several actions share is shown in full, with the other actions in `sharedWith` and a note that says so. None of those actions gets a paid amount of its own.
- A return belongs to an action only when that action alone paid the contract. Otherwise it stays with the cycle that owns the contract, or with the group when the action is in no such cycle. When a contract returned nothing, that is a true zero for all of its actions.
- `GET /funding-groups/:group/cycles/:cycle/summary` adds up the matched projects of the cycle, each once. Its `contracts` has one entry for each contract that the cycle owns, listed in `CYCLE_CONTRACTS`. The cycle's paid amount can be lower than its contract's, because the contract may also pay for actions outside the cycle.
- A cycle that pays any project in a stablecoin has no total in ada.

The payment and return figures typed in on 19 November 2026 are no longer read. Their copies in `funding_cycles` stay for the migrations that wrote them, and every reader replaces them with the chain's.

## What the pages show

Built in #871. The proposal page and the action page draw the same parts, from [`TreasuryTracking`](../../frontend/src/components/budget/TreasuryTracking.tsx).

- **One row for each milestone**, in order of position: name, state, date, amount and transaction. A milestone that pays in two assets is one row with both amounts.
- The name is the project's own label. When two milestones share a label, "Milestone 9" stands beside it. Without a label, "Milestone 9" is the name.
- A paid, paused, cancelled or replaced milestone shows the date of its transaction. A scheduled one shows the date it can be claimed from, and its link opens the transaction that last changed it.
- "Ready to claim" is worked out on the page: scheduled, and its date has passed.
- Each state has its word and its own mark, so it reads without colour.
- With more than 25 milestones on a page, every project's list starts closed. Its counts by state stay in view.
- A whole contract always shows received, sent out, returned and held in ada. Its other movements, such as paid to vendors, show when they are not zero.
- The reasons and state names are translated on the site. The API's own `reason` and `note` are in English and are not shown.
- Transactions always open on Mainnet, and Preview adds a Mainnet label.
- The "As of" date is the day in the time zone its time is given in: UTC, or the reader's own zone when they chose local time.
- "Not available" for what was returned gives its own reason on the proposal page, where it stands in a separate section.

### Evidence and approvals

Built in #875. Each milestone has one closed part, from [`MilestoneEvidence`](../../frontend/src/components/budget/MilestoneEvidence.tsx). A paused milestone names the reason for the pause in its button.

- It gives the pause reasons, description, acceptance criteria, evidence and approvals, under "From Sundae" and the date of the reading. That is a UTC day, as on the milestone's row.
- The description is there because many milestones have their criteria in it and an empty criteria field: 131 of 585 on 28 December 2026.
- An approval shows its date and the signer's key hash, because Sundae names nobody. We do not say whose key it is.
- "Reason for the pause" belongs to a milestone that the chain says is paused. On any other it is "Reason for an earlier pause".
- The text is plain text. An address is a link only when it is `https` or IPFS, and IPFS opens through our own gateway. Any other address is left out, and its name stays.
- The API sends it as `evidence` on each contract of `distribution`, from [`milestone-evidence.ts`](../../backend/src/treasury-contracts/milestone-evidence.ts): null while Sundae has never been read, and no entry for a milestone that Sundae does not list. It has no part in any figure. The addresses in it are not checked.
- **A text is placed by label and claim date.** Sundae's `number` decides only between milestones that share both. On the reading of 28 December this places all 584 milestones of the 69 projects we track, 11 of them at another position than their number.

`/en/dev/treasury-tracking` shows every page state on a development build.

### Group and entity pages

Built in #872.

- `GET /funding-groups/:group/contracts` has one entry for each contract of the group's cycles (`CYCLE_CONTRACTS`), whichever cycle the page shows. A group with no contract gets an empty list, and its page has no section for it.
- `total` adds the contracts up by asset. What one of them sent to another is `movedWithin`, and is left out of `movedIn` and `movedOut`, so the [balance equation](#balance-check) holds for the total too. The contracts are saved one by one, so a transfer that only one side has recorded yet stays in `movedIn` or `movedOut`. It is null while any contract is unavailable.
- Every contract has its `address`. `budgetUrl` is set only for the three contracts that Sundae lists: Intersect 2025, Intersect 2026 and the DeFi Liquidity Budget. The page links to the budget when there is one, and to the address in the reader's explorer otherwise.
- The five Amaru 2026 contracts published no name. Theirs are in [`group-contracts.ts`](../../backend/src/funding-groups/group-contracts.ts).
- A token that we do not know is counted, not named, and its amount is not shown. The Amaru contracts hold a few of these.
- An entity's Distributed adds up the projects matched to its actions, each once. Ada and each token are separate amounts. An entity paid only in stablecoins shows milestones completed, with the amount paid beside it.
- **A project behind several actions** is the entity's own when it is the only entity tied to every one of them, as TxPipe, Vacuumlabs and MLabs are. It is then counted once. When any of the actions belongs to somebody else, or to nobody we know, the project is listed whole under "Shared projects", with the date it was read, and is in no total.
- An entity's page shows a whole contract only when every action that paid it is that entity's, as for Blink Labs and HLabs. The DeFi Liquidity Budget has no entity yet, so no page shows its row.

### Pulse

Built in #876. [`TreasuryActivityReader`](../../backend/src/activity/treasury-activity.ts) reads the saved movements for the site-wide activity feed, which Pulse and the home page show.

- The feed has `paid`, `paused`, `resumed`, `returned` and `sent_out`. The rest is upkeep, stays inside the contracts, or is a small top-up.
- **One transaction gives one item for each kind.** Its amounts are added up by asset, and all its projects are named. Milestones paid together are one item with their number.
- The time is the block's. Items appear with the run that saves them, up to 15 minutes later, and a rolled-back transaction leaves the feed after the run that removes it. A page that is already open does not get an item that is older than its newest event. It shows after a reload.
- **Left out:** projects marked as tests, and direct sends under 25 ada, USDM or USDCx. On 27 December 2026 that was six transactions of 14 or less; the next was 47 ada. Under 25 ada beside another asset is what the output needs, and is not shown.
- An item links to a governance action only when a person confirmed the match: every action of the project, or the one action that alone paid the contract. A suggested match for a second action, or a match to another project of the contract, is enough to leave the link out. Otherwise it names the project or contract and has no action link.
- A return is a treasury donation as well. The feed shows the return and leaves out the donation with the same transaction.
- While a contract does not balance, its items stay, with "Not available" and the reason in place of the amount.
- The items belong to no kind, DRep or action, so a filtered feed has none of them. Only a site on Mainnet has them.
- Nothing here sends a notification. If that is added, it goes through the existing queue jobs and leaves out old transactions.

### Treasury analytics

Built in #877. `GET /analytics/treasury` has a `distribution` block, and the Treasury tab draws one card each for ada, USDM and USDCx from it.

- **Every tracked contract, by epoch:** `received`, `otherIn`, `paid`, `sentOut`, `depositOut`, `returned`, and `held` at the end of the epoch. The same flows add up to the group pages plus the contracts in no group. `held` in an epoch follows from all movements up to it, so it does not depend on the period chosen.
- Moves between contracts have no figure here. Each contract is read on its own, so while only one side of a move is recorded it changes `held` until the next run.
- The series start at the first movement and stop at the epoch of the oldest reading. A longer period is `partial` with the reason `contracts_behind`, and each card says at which epoch its figures end.
- `flows.data` is null while any contract is unavailable. `unavailable` names each one with its reading, and the cards show those names in place of the charts.
- The stablecoins have no `received`: the Cardano treasury pays in ada, so what arrives is `otherIn`.
- **Coverage** adds up every enacted withdrawal to the end of the period by the address it paid: a contract we track, an ordinary wallet, or a script we do not know. It needs no reviewed match, so a new withdrawal counts at once. It is unavailable while any enacted amount is missing, and `partial` with the reason `proposals_behind` while the list of proposals ends before the period does. On 27 December 2026 it was ₳752,077,136 of ₳804,427,136, or 93.5%.
- `uncollected` is given only for a period that reaches the reading, because the past amount is not kept.
- `distribution` is null off Mainnet, and Preview has no such cards.

## Preview

The funded contracts are on Mainnet, so **Preview reads the Mainnet contracts, read only**.

- Preview's group, cycle and proposal pages already show Mainnet budgets, so live Mainnet figures belong there. They carry a Mainnet label on Preview.
- The job has its own network and gateway settings, separate from `CARDANO_API_URL`, which stays on Preview's network. On production both are Mainnet. If they are missing the job is off and pages show "Tracking off".
- Pages about Preview's own chain (governance actions, Pulse and Treasury analytics) show tracking only where the networks match. Those parts are tested with fixtures and in a local run against Mainnet, then checked on production after release.
- CI never calls a gateway. It uses recorded Mainnet transactions, kept in the repository.

## Checked against the chain

The rules above were run over all 15 funded instances, up to block 14,366,359 on 27 December 2026:

| Check                                                 | Result                                                                        |
| ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| Transactions classified                               | 1,371. None failed its scripts. Reading by payment credential finds no others |
| Balance, against live unspent outputs                 | Every instance and asset matches to the last unit                             |
| Projects                                              | `funded = paid + cancelled + scheduled + paused` in every instance and asset  |
| Payouts                                               | 256 transactions. None left money unexplained                                 |
| Intersect 2025 paid                                   | ₳224,640,071 in 325 milestones                                                |
| Intersect 2025 deposit taken back out                 | ₳10 in one transaction, not in the paid figure                                |
| Intersect 2025 returned                               | ₳23,178,772 in four transactions                                              |
| Moved from Intersect 2025 to 2026                     | ₳18,404,531 in three transactions                                             |
| Intersect 2025 out, not paid to vendors or taken back | ₳328,343,220: ₳286,759,917 sent out, ₳18,404,531 moved, ₳23,178,772 returned  |

`Modify` with a payout or a higher milestone total, `SweepVendor` and `Malformed` have not happened in these instances. Their rules come from the contract source.

## Test cases

- Each row of [Real cases](#real-cases), from a recorded transaction, gives exactly that result.
- The totals in [Checked against the chain](#checked-against-the-chain), from recorded transactions up to that block.
- Payout `92c602a6d14e…` records the full milestones as `paid`, and the vendor's added ada as `other_in`.
- ₳10 sent from a wallet to the Intersect 2025 vendor contract in [`35eb9940…`](https://cardanoscan.io/transaction/35eb99407e7841dbaba0365dc8fef3c672fa141d8e6e4d9a2a109858361a4709), and withdrawn in [`76ea3cc3…`](https://cardanoscan.io/transaction/76ea3cc35a57834ed06dc2f63433788a989a4c612539dea98f5adb95e610c47b), is `other_in` then `deposit_out`. It creates no project and adds nothing to `paid`.
- A payout with a `complete` note, a broken note or no note gives the same amounts.
- `ER-0004a-25` ends with 18 positions, and its repeated labels stay separate.
- `Modify` with a matured payout, `Modify` that raises the milestone total, and `SweepVendor`, from constructed transactions.
- Two runs in a row change nothing. A block replaced within 2,160 blocks removes its movements and restores milestone states. A failed page removes nothing. A gateway behind our last tip removes nothing.
- Removing one movement, `funded` and `cancelled` included, makes that instance, and every total that includes it, unavailable.
- When the amounts held cannot be read, the stored rows and figures are the same as before the run.
- Every page state above renders its text, in every supported language. No missing figure renders as zero.
- Every milestone in a recorded Sundae reading is placed on its own chain position, and none twice.
- HTML in Sundae's text shows as text, and `javascript:` and `http` addresses are never links.
- Two Sundae readings report the ₳61,000 on `ER-0004a-25` once. A partial or changed answer keeps the last good reading. No answer changes a chain table, and neither does turning the job off.

## Left to the builder

- Settled in #867: transactions and unspent outputs can be listed by payment credential, written as `script1…` in place of the address, and transactions take a starting block with `from`. Checked on 27 December 2026 against the provider that the gateway passes these two reads to, not through the gateway itself.
- Settled in #867: the settings and key are in [Cardano on-chain data gateway](../cardano-api.md#treasury-contract-tracking).
- Each new table is listed in [`registry.ts`](../../cms/src/app-models/registry.ts), as [CMS app models](cms-app-models.md) requires.
