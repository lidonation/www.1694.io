# Serving project comparisons (#942)

One request gives everything needed to compare up to four funded projects, and another lists every tracked project. The comparison page (#947), the explorer (#950), the delivery record (#945) and the agent tools (#954) read the same figures.

[Spec 939](939-compare-projects.md) decides the words, rows, addresses and limits. [Spec 864](864-treasury-tracking.md) decides every amount, state and date. This spec says how the API answers.

## Requirements

- **R1** One request returns one to four projects in the order asked. Each has its title, vendor, contract, kind of work, totals by currency, milestones, history and approvals.
- **R2** Totals are paid, scheduled, paused and cancelled, and what was set aside. They come from the functions that the proposal and action pages use. Each currency is apart, and there is no sum over currencies.
- **R3** A milestone is listed once with its state, claim date and the date of its state, also when it pays in two currencies.
- **R4** History has the date of each pause, resumption, change and cancellation, with its amount where the chain gives one.
- **R5** Each answer says when the chain was read. A contract that does not balance gives a reason and the date of its last good reading, and never a figure or a zero.
- **R6** Each approval has its enactment date, the amount it approved, how many other projects it pays for, and its votes. What cannot be read within 2 seconds is left out with a reason, and the rest is still returned.
- **R7** An ID that is not in the record is named in the answer, and the others are returned. More than four, or none, is refused with a 400 that says so. A repeated ID counts once.
- **R8** The list has every tracked project except test projects. It can be searched, filtered and sorted as [spec 939](939-compare-projects.md#explorer-settings) says, 50 to a page.
- **R9** Only reviewed matches, reviewed vendors and confirmed kinds of work are returned.
- **R10** Nothing here starts work in the backend.
- **R11** The public API has the same two routes. Its database role cannot read who reviewed something, or why.

## Routes

| Route | Gives |
| --- | --- |
| `GET /treasury-projects` | The list |
| `GET /treasury-projects/compare?project=…&project=…` | The comparison |
| `GET /v1/treasury/projects` | The list, on the public API |
| `GET /v1/treasury/projects/compare?project=…&project=…` | The comparison, on the public API |

`project` is the `key` of a project: the first 8 characters of the contract's instance ID, a colon and the project ID. `key` is null for a project that has no ID, or that shares it with another one in its contract. Such a project is listed and cannot be compared.

The list takes the settings of the explorer under the same names: `q`, `kind`, `vendor`, `contract`, `state`, `sort`, `dir`, `currency` and `page`. It also takes `pageSize`, up to 100 on the site and 50 on the public API. An earlier slug of a vendor, or that of a merged one, works too.

## The answer

- `figures` is null while the contract cannot be shown, and `reason` says why. `milestones` and `history` are null then too. Title, vendor, kind and approvals stay.
- `figures.paysIn` names the currencies a project is paid in. The ada that a stablecoin payment carries has its own line in `totals` and is not in `paysIn`.
- `figures.milestones` counts milestones by state. `ready` counts scheduled ones whose date has passed, and they are also in `scheduled`.
- `figures.dates` has the first, next and last claim date, by the rules of spec 939. The public API names the claim date of a milestone `payableFrom`, because `claim` means an entity's claim there.
- A change that cancels money is one entry in `history`, `cancelled`, with its amount. Any other change is `changed` and has no amount. A pause saved before pauses had amounts has `amounts: null`.
- `approvals` is empty for a project without a reviewed match, and `approvalReason` says so. A project without an ID can only be matched through its contract as a whole, as Blink Labs' is, and the reason says that instead.
- The list says `approved`, the first enactment of a project's actions. It is null when one of them cannot be read, because that one could be the first. `vendors` and `contracts` name what its filters can choose from.

## The chain

The figures are in the app's database, where the queue keeps them fresh. Enactment dates, approved amounts, titles and votes come from the gateway at request time.

- The tracked contracts are on Mainnet. A site on another network cannot read their actions, so its approvals have a reason and no facts.
- The site answers without what the gateway does not give in 2 seconds. Each action is read on its own, so a slow one does not take the others with it. The public API answers `503`, because other people store its answers ([spec 901](901-public-api-contract.md#failed-reads)).

## The public API's database role

Migration `1798860000000` adds two views, `treasury_reviewed_matches` and `treasury_confirmed_kinds`. They have only reviewed rows, without the reviewer, the evidence or the note. Both APIs read them. The role also gets the columns it needs of the contract tables, without the address that received a payment.

## Test cases

| Test | Requirement | Case | File |
| --- | --- | --- | --- |
| T1 | R1, R3 | A project with a paused, a cancelled and a replaced milestone has each in its own state | `treasury-contracts.sql.spec.ts` |
| T2 | R2 | Two currencies give two totals and no sum. Nothing cancelled is 0 | The same |
| T3 | R3 | `CTW-26-0003` has 18 rows and 9 milestones | The same |
| T4 | R2, R4 | A change that lowers the total has a cancelled amount and no cancelled milestone | The same |
| T5 | R5 | A contract that does not balance gives a reason and no figure, and the other project is whole | The same |
| T6 | R7 | One unknown ID of three is named and two are returned. Order is kept, and a repeated ID counts once | The same |
| T7 | R7 | Five IDs, or none, get a 400 | `tracked-projects.http.spec.ts` |
| T8 | R8 | Each sort in both directions with missing values last, each filter, and search | `tracked-projects.spec.ts` |
| T9 | R8 | No test project is listed, and the project without an ID has no key | `treasury-contracts.sql.spec.ts` |
| T10 | R6 | A slow or failed vote leaves a reason, a slow action does not hide the others, and the public API answers 503 | `project-approvals.spec.ts` |
| T11 | R9 | A suggested vendor, match or kind is not returned. A merged vendor shows the entry that stays | `treasury-contracts.sql.spec.ts` |
| T12 | R11 | The public role serves both routes and cannot read a reviewer | `entity-data.sql.spec.ts` |
