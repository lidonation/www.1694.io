# Comparing funded projects (#939)

DReps, and later everyone, can put two to four treasury projects side by side, find every tracked project in one table, and see what the team behind an open request did with earlier treasury money. This spec sets the rules, words, addresses and boards. Tickets #940 to #954 build it. It answers [#938](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/938).

[Spec 864](864-treasury-tracking.md) decides every amount, state and date. Nothing here changes it.

**Waiting for Lido Nation:** the points in [Decisions to confirm](#decisions-to-confirm).

## Starting point

Read from the public API on 1 January 2027. It returns the 67 projects that a reviewer matched to an action. The 68th is Blink Labs' Dingo. Its contract is matched as a whole and the project has no ID, so the API does not return it.

| Fact | Number |
| --- | --- |
| Milestones of the 67 projects | 594: 381 paid, 137 scheduled, 29 paused, 27 cancelled, 20 replaced |
| Projects paid in a stablecoin | 9: seven in USDCx and two in USDM |
| Projects paid only in ada whose amount differs from what their actions approved | 30 of 58 |
| Contracts that hold these projects | 2, both run by Intersect |
| Most milestones in one project | 27 |
| Longest title | 100 characters |
| First and last claim date | 31 July 2025 and 29 March 2028 |

- **Count milestones, not rows.** The database has one row for each milestone and currency. The 644 milestones in #939 are such rows, for all 68 projects. The 67 projects above have 623 rows for 594 milestones.
- **The approved amount is not the project's amount.** One action of ₳96,817,080 pays six projects, and another of ₳5,885,000 pays three. Some projects share an action, and some actions keep part of the money outside the project.

## Requirements

### All views

- **R1** There is no score, rank, winner or verdict, and no figure is coloured as good or bad. No view is ordered by quality.
- **R2** "Paid" is never worded as delivered, completed or done. The [state words](#state-words) are used everywhere.
- **R3** Each currency has its own line. Nothing is converted, and two currencies are never added.
- **R4** A missing figure reads "Not available" with its [reason](#missing-figures). It is never zero, empty or left out. A true zero is shown as zero.
- **R5** A project's amount is the money set aside for it. What its governance action approved stands beside the action and is never called the project's amount.
- **R6** A milestone counts once, also when it pays in two currencies.
- **R7** A state has a word and its own mark, so it reads without colour. All states have the same neutral colours, here and on the project's own page.
- **R8** Every view says when its figures were read, and that money sent to ordinary wallets is not tracked.
- **R9** Loading, empty, one source unavailable and failed each have their own state, as on the boards. One project or source that cannot be read never hides the others.
- **R10** All text is in the six languages, and a person checks the state words in each. Both themes use the design tokens.
- **R11** Everything works by keyboard, with a screen reader and at 375 px, where the page never scrolls sideways.

### Comparison

- **R12** Two to four items can be compared. Projects and one open request can be mixed. Entities are compared only with entities.
- **R13** The [address](#addresses) holds the whole comparison, in the order of the columns. A link, Back and Reload show the same one.
- **R14** The rows are those in [What the comparison shows](#what-the-comparison-shows), in that order, for every project.
- **R15** The milestones of all projects stand on one time line with the same scale. The same dates are there as text.
- **R16** On a phone, one fact shows at a time, with the projects below each other.
- **R17** A renamed, removed or unknown project never breaks the address. See [Renamed and removed](#renamed-and-removed).
- **R18** An open request looks different from a funded project, and none of its figures is added to an awarded one. See [Open requests](#open-requests).

### Explorer

- **R19** The table lists every tracked project except the contract's test projects, 50 to a page, with the columns in [What the explorer shows](#what-the-explorer-shows).
- **R20** The default order is the newest approval first. Each sort works both ways, and rows without a value come last in both directions. Rows with the same value go by title and then by the `project` value, always from A to Z.
- **R21** Up to four projects can be ticked and compared. The ticks, filters and order survive Back and Reload. A fifth tick is refused with a message.

### Delivery record

- **R22** An open request shows the earlier treasury projects of its vendor, with totals by currency and milestones by state. Grants stand apart, because a committee accepts their milestones.
- **R23** "No earlier award on record" and "We do not know which organisation is behind this request" are different answers. The second is never shown as an empty record.
- **R24** Only reviewed links decide who the vendor is.

### Kind of work

- **R25** Each project and open request has one main [kind of work](#kinds-of-work). It is public only after a person has confirmed it.

### Speed

- **R26** The [speed limits](#speed-limits) are met.

## Words

### State words

Lido Nation approved the texts for paid, paused and cancelled on 1 January 2027. The words are those the site already uses.

| State | Word | With a date | What it means, shown on request |
| --- | --- | --- | --- |
| `paid` | Paid | Paid on (date) | The contract released this money. It does not say whether the work was delivered. |
| `scheduled` | Scheduled | Can be claimed from (date) | This payment is planned. The vendor can claim it from this date. |
| `scheduled`, date passed | Ready to claim | Can be claimed since (date) | The date has passed and the vendor has not claimed this payment yet. |
| `paused` | Paused | Paused on (date) | This payment is on hold and can be resumed. |
| `cancelled` | Cancelled | Cancelled on (date) | This payment was removed from the project and was not paid. |
| `replaced` | Replaced | Replaced on (date) | A change to the project put other milestones in its place. |

- "Ready to claim" counts as scheduled in every total.
- The progress line reads "12 of 16 milestones paid". Cancelled and replaced milestones are not in the 16.
- The proposal page says "milestones completed" for a contract that pays in a stablecoin. #946 changes it to "milestones paid", so that one project reads the same everywhere.
- "Delivered" stays for grants, where a committee accepted the work.
- Do not write late, overdue, failed, best or worst. A claim date that has passed is not a missed deadline.

### State marks

The project page shows Paid in green, Paused in amber and Cancelled in red today. That is a verdict in colour. #946 changes the one shared map in [`TreasuryTracking`](../../frontend/src/components/budget/TreasuryTracking.tsx) to the neutral badge, so every page changes together. The marks stay: tick for paid, dot for ready, ring for scheduled, square for paused and dash for cancelled. Replaced has the same dash as cancelled today, and only its outline sets it apart. The time line has no outline, so #946 gives replaced a broken dash and keeps the outline on its badge.

### Missing figures

| Case | What shows |
| --- | --- |
| The contract does not balance | "Not available", "The last check found that this contract does not balance, so its figures are not shown." and the date of the last good reading |
| Not read yet | "Not available" and "These figures have not been read from the chain yet." |
| Tracking is off, as on a site without the Mainnet contracts | One message for the page: "Treasury tracking is not running on this site." |
| The figures are over an hour old | The figures, their date and the existing warning |
| No reviewed match to an action | "Not available" and "No one has matched this project to a governance action yet." |
| A project without an ID, in a contract that is matched as a whole | "Not available" and "A governance action is matched to the whole contract, and not to this project by itself." |
| The vote could not be read | "Not available" and "The chain could not be read just now." The figures above it stay |
| No reviewed vendor | "Not known yet" |
| No reviewed kind of work | "Not reviewed yet" |
| No scheduled milestone is left | "None left", because that is an answer and not a gap |
| Every milestone was cancelled or replaced | "No milestones left" for "Milestones paid" and "Last claim date", never "0 of 0" |
| An open request | "Not funded yet", in every row that cannot exist before funding |

## Addresses

| Page | Address |
| --- | --- |
| Explorer | `/cardano-treasury-projects` |
| Comparison | `/cardano-treasury-projects/compare` |

### Comparison settings

| Setting | Value | Times |
| --- | --- | --- |
| `project` | The first 8 characters of the contract's instance ID, a colon, and the project ID, such as `51486a2f:CTW-26-0011` | 0 to 4 |
| `request` | The ID of a governance action, or of a budget proposal as on its own page | 0 or 1 |
| `entity` | The entity's slug | 0 to 4, and never with the other two (#952) |

- Each item has its own `project=`, because IDs contain commas, spaces and brackets, such as `EC-0006-25,EC-0007-25,EC-0010-25`. Every value is percent-encoded.
- The contract is part of the value, because two contracts can use the same project ID.
- The chain does not force a project to have an ID, or a different one from others in its contract. Such a project is listed without a tick box, with "This project has no ID of its own, so it cannot be compared." There is one today: Blink Labs' Dingo.
- The columns follow the order in the address, across `project` and `request`. Read that order from the query string itself: the `searchParams` of a Next.js page group values by name and lose it. A repeated item is dropped without a notice.
- With more than four items, the first four show with the notice "You can compare up to four. The rest were left out." The API refuses more than four with a 400 that says so.
- An address that mixes entities with projects or a request shows no comparison. It says "Projects and organisations cannot be compared with each other" and links to both lists.
- With no item the page shows the picker, and with one it shows that item and asks for another.
- A setting that is not on this list is dropped with the existing notice.

### Explorer settings

| Setting | Values | Default |
| --- | --- | --- |
| `q` | Title, project ID or vendor, up to 512 characters | none |
| `kind` | A [kind of work](#kinds-of-work), or `unreviewed` | all |
| `vendor` | The entity's slug, or `unknown` | all |
| `contract` | The first 8 characters of the instance ID | all |
| `state` | `paid`, `scheduled`, `ready`, `paused`, `cancelled`: at least one milestone is in it. `scheduled` includes those that are ready to claim, as in the totals | all |
| `sort` | `approved`, `name`, `set-aside`, `paid`, `next-claim`, `paused`, `cancelled` | `approved` |
| `dir` | `asc`, `desc` | `asc` for `name` and `next-claim`, otherwise `desc` |
| `currency` | `USDCx`, `USDM`: the one currency that the amounts sort by | ada |
| `page` | A page number | 1 |
| `pick` | A ticked project, written as in the comparison | none, up to 4 times |

Defaults are never written. Ticking does not add a step to Back. Changing a filter keeps the ticks and drops the page.

### Search engines

The explorer is in the sitemap, and its canonical address leaves out every setting. The comparison is `noindex, follow` and is not in the sitemap, because four places give millions of addresses. A shared link still has a title and a preview with the names of the projects.

## What the comparison shows

Each project is a column, and its title, vendor, contract, kind of work and "Remove" are at the top. The title links to the project on its proposal or action page. Long titles wrap and are never cut.

| Group | Row | What it holds |
| --- | --- | --- |
| Money | Set aside for the project | Paid, scheduled, paused and cancelled together, by currency. This is `funded` in spec 864 |
| | Paid so far | By currency |
| | Still scheduled | By currency, "Ready to claim" included |
| | Paused | By currency. Zero when nothing is paused |
| | Cancelled | By currency. This money went back to the contract, not to the Cardano treasury |
| Milestones | Milestones paid | "12 of 16 milestones paid" |
| | By state | One line for each state that has any |
| Dates | First claim date | The earliest of all milestones |
| | Next claim date | The earliest scheduled one. When it has passed: "Ready to claim since (date)". When none is scheduled: "None left" |
| | Last claim date | The latest milestone that is not cancelled or replaced |
| History | Pauses and resumptions | The date of each, and the amount it was about, by currency |
| | Changes and cancellations | The date of each, and the amount that was cancelled |
| Approval | Governance action | Each action that approved it, with a link, its enactment date and the amount it approved |
| | Vote result | The share of DRep stake that voted yes with the share needed, and the committee's votes |

- **Ada beside a stablecoin.** A payment in USDCx or USDM carries about 1.2 ada that its output needs. It shows on its own line under the stablecoin, as on the project page. A zero of that ada is left out, because the stablecoin line already answers the row. A project paid in a stablecoin has no value when a list is sorted by ada.
- **Cancelled money without a cancelled milestone.** A change can put smaller milestones in place of others. The difference is in "Cancelled", and the milestones are "Replaced". So take the amount from the `cancelled` movement of [spec 864](864-treasury-tracking.md#projects-and-milestones), never from the sum of cancelled milestones.
- **One action for several projects:** under the approved amount, "This action also pays for 5 other projects."
- **Several actions for one project:** every action is listed with its own amount. They are not added up.
- **History is dated, not counted.** One transaction can pause several milestones, so it is one line. The tables keep the amount of a pause and not its number of milestones. Nothing adds up the amounts of pauses. When there is none, the row reads "None on record".
- Later rows (#951): outputs, code activity and Catalyst awards come after Approval, each with the day it was read.

### Time line

- One lane for each project, in the order of the columns. The scale runs from the first to the last claim date of all of them, and further when today is outside them. A line marks today.
- A project whose figures are not available has no lane, and the text below says so. With no lane at all, the time line is left out.
- A mark stands at the date the milestone can be claimed from, in every state, so that schedules can be compared. Its shape is the state's mark.
- Milestones of one project with the same date and state are one mark with their number. Marks that would touch stand below each other, and the lane grows.
- The picture is hidden from screen readers. "Dates as a list" below it has every milestone with its state, claim date and the date of its state. It is closed at first.

### Phone

Below 768 px each row becomes a block: the name of the fact, then each project's short name with its value beside it. The short name is the title, cut after a whole word to at most 32 characters with "…". When two would read the same, each has its project ID instead. A request reads "Open request", because there is only one. Screen readers get the full title. The project names stay at the top while the page scrolls, and "Jump to" opens a group. The time line keeps one lane for each project at the width of the screen. Nothing is left out.

### Picker

"Add a project" opens a search by title, project ID and vendor over the list of #942. It says which projects are chosen already. Look at [`ComparisonPickers`](../../frontend/src/components/constitution/ComparisonPickers.tsx) first, and build it on UI SDK. With four items the button is off and says why. Focus goes to the new column after adding, and to the next "Remove" after removing. Both are announced.

## Renamed and removed

| Case | What happens |
| --- | --- |
| Title changed | The address has no title, so it still works. The new title shows |
| Vendor renamed or merged | The entry that stays shows, with its current name |
| Entity's slug changed or merged (#952) | The old slug opens the entry that stays. Two that became one show once |
| Match to an action removed or corrected | The project stays. Its approval rows follow the match |
| Project gone after a rollback, or marked as a test | Its column reads "This project is not in our record" with the ID from the address. The others show. "Remove" takes it out |
| Unknown or mistyped ID | The same |
| No item is known | The message, and the picker |
| Request enacted | The column says "Enacted on (date)". When a reviewer has matched a project, "Compare the funded project" puts that project in the same place |
| Request expired or dropped | The column stays and says "Expired on (date), not funded" or "Dropped on (date), not funded" |

The address is never rewritten by itself, so a shared link keeps what its author chose. The API names every ID it does not know and returns the others.

## Open requests

An open request is a governance action, or a budget proposal, that asks for treasury money and is not funded yet.

- Its column has the badge "Open request", a dashed border and the label "Asked for" in place of "Set aside for the project".
- "Asked for" has its own row above the money rows. That row exists only when a request is compared, and reads "Funded" for projects.
- Money, milestones, dates and history read "Not funded yet". They are never zero.
- Approval has the vote so far with "Voting until (date)". It is marked as not final.
- It has no lane on the time line. Text below the picture says so.
- It is not in the explorer, which lists funded projects.
- The button in #948 puts the request first.

## What the explorer shows

Use the shared [`Table`](../../frontend/src/components/ui/Table.tsx) in its `dense` density, and follow [spec 911](911-entity-directory-views.md#table) for sorting, missing values and phone rows. A row is at least 48 px high and grows with a long title, which wraps and is never cut.

Columns, in this order: a tick box with the project's title and ID, vendor, kind of work, set aside, paid so far, next claim date, paused now, cancelled, approved.

- "Paused now" and "Cancelled" count milestones, as the project page does. They are not the number of times a project was paused.
- "Approved" is the date the action was enacted. With several actions it is the first.
- A project without a reviewed match is listed too. Its vendor reads "Not known yet" and its approval "Not available".
- A project whose contract cannot be read keeps its row, and its figures read "Not available".
- The ticked projects stand in a bar at the bottom with "Compare", which needs two. Ticks stay when a filter hides their rows.
- A fifth tick does nothing and the bar says "You can compare up to four. Remove one first." It is announced.
- Below 768 px a row is a block with the tick box, title, vendor, set aside and paid. "More figures" has the rest.
- The line above the table says what it leaves out: "Money sent to ordinary wallets is not tracked, so those projects are not here."

## Delivery record

Extend [`TrackRecordCard`](../../frontend/src/components/budget/TrackRecordCard.tsx). It stands on proposals and on governance actions that ask for treasury money. Its title is "Earlier treasury funding".

| Case | What shows |
| --- | --- |
| Treasury projects | How many, set aside and paid by currency, milestones by state, and a link to each project |
| Grants | Their own part, with the existing words |
| Vendor known, nothing earlier | "No earlier award on record" and the date the record was read |
| Vendor not reviewed | "We do not know which organisation is behind this request, so we cannot show its earlier awards." |
| One contract cannot be read | The project is named with its reason. The total is "Not available", because a sum of the rest would be too low |

- A project that two vendors share is listed and marked "Shared", and is in no total, as on the [entity page](864-treasury-tracking.md#group-and-entity-pages).
- "Compare" opens the request and its vendor's three newest projects. It is there only once #947 is live.
- A paused milestone is a fact with a date. It gets no warning.

## Kinds of work

| Address | Name | What belongs there | Examples |
| --- | --- | --- | --- |
| `core-protocol` | Core protocol | The node, consensus, scaling and other parts that the network runs on | Leios, Hydra, Mithril |
| `developer-tools` | Developer tools | Languages, libraries, data services and explorers that builders use | Pallas, PyCardano, Blockfrost |
| `wallets-apps` | Wallets and apps | Software for people who hold or use ada | Daedalus, hardware wallets, Eternl |
| `research` | Research | Studies and specifications whose result is knowledge | Cardano Vision, product research |
| `governance` | Governance and administration | Running governance, committees and budgets | Intersect coordination |
| `community-events` | Community and events | Events, education, marketing and sponsorship | Cardano Summit, TOKEN2049 |
| `markets` | Markets and liquidity | Exchange listings, market making, stablecoins and loans | Flowdesk, Anzens |
| `grant-programmes` | Grant programmes | Money that is handed on to other teams | Cardano Builder DAO, PRIME |
| `other` | Other | Anything that does not fit | |

- Choose by what most of the money pays for, not by who does the work. When two fit equally, take the one that is first in this table. Never force a fit: use Other.
- The kinds are stored, reviewed and changed as [spec 941](941-kinds-of-work.md) says.
- A tool may suggest a kind. A suggestion is never public.
- A new request is reviewed within 3 working days after it appears. Until then it reads "Not reviewed yet" and has no list of similar projects (#948).
- Each confirmed kind has its reviewer and date. Changing one keeps the earlier value.

## Speed limits

| What | Limit | Measured |
| --- | --- | --- |
| API answer for four projects, compressed | 30 KB | 4 KB for the milestones of the four largest projects today, without history and votes |
| The same, 95th percentile at the server | 500 ms with the votes already in the gateway's cache, 2 s without | Not built. One action page took 0.6 to 1.9 s from a laptop in five requests, over the network |
| API answer for the whole list, compressed | 40 KB | 9 KB for today's 67 projects |
| The same, 95th percentile at the server | 500 ms | Not built |
| JavaScript added to any other page | 0 KB | Not built |
| JavaScript of the comparison and the explorer, each, beyond the shared shell | 30 KB compressed | Not built |

When the vote takes longer than 2 s, the answer comes without it and the row gives its reason. #949 measures these on production.

## Boards

In [`939-compare-boards.html`](ui-ux/assets/939-compare-boards.html). Download it and open it in a browser. Choose a board, 1440 or 375 px, and light or dark. `#comparison/375/dark` in the address opens one board directly.

Titles, amounts, states and dates of funded projects, and the open Mithril request, are real and were read on 1 January 2027. Kinds of work are not reviewed. Vendors come from the action's entity, not from a reviewed link. The delivery records stand on invented requests, and the outages are invented. The explorer boards count the 67 projects that the API returns. History shows only what the current state of a milestone tells, because the API has no earlier pauses.

| Board | What it shows |
| --- | --- |
| `comparison` | Three ada projects, with paused and cancelled milestones |
| `comparison-two-currencies` | Projects in USDCx, USDM and ada, side by side |
| `comparison-open-request` | An open request beside a funded project |
| `comparison-empty` | The picker, with no project chosen |
| `comparison-loading` | Loading |
| `comparison-source-unavailable` | One contract does not balance, and the other project still shows |
| `comparison-unknown` | One project is not in our record, and a fifth was left out |
| `comparison-failed` | The request failed |
| `explorer` | The table, with two projects ticked and amounts in three currencies |
| `explorer-limit` | A fifth tick is refused |
| `explorer-loading` | Loading |
| `explorer-no-match` | No project matches the filters |
| `explorer-source-unavailable` | The rows of one contract have no figures |
| `explorer-failed` | The request failed |
| `record` | Six earlier projects, one with a paused milestone |
| `record-two-currencies` | Earlier projects in ada and USDCx |
| `record-none` | Vendor known, no earlier award |
| `record-not-known` | Vendor not reviewed |
| `record-loading` | Loading |
| `record-source-unavailable` | One contract cannot be read, so there is no total |

`python3 -m unittest test_compare_boards` in `docs/specs/ui-ux/checks` checks that this spec and the boards agree.

## Test cases

| Test | Requirement | Case | Ticket |
| --- | --- | --- | --- |
| T1 | R1, R7 | No view has a score or an order by quality, and every state badge has the same colours. In greyscale each state is still told apart | #946, #947, #950 |
| T2 | R2 | Search the texts of the three views in six languages: no treasury milestone is called delivered or completed | #946, #949 |
| T3 | R3 | Leios (USDCx), Daedalus (USDM) and Tx3 (ada) side by side: a line for each currency, no sum and no conversion | #942, #947 |
| T4 | R4, R9 | One of two contracts does not balance. Its project has a reason and no zero, and the other shows in full | #942, #947 |
| T5 | R4 | `EC-0001-25` has nothing cancelled: the row reads ₳0, not "Not available" | #942, #947 |
| T6 | R5 | `EC-0013(1,2,7)-25` has ₳3,975,000 set aside, and its action approved ₳5,885,000. Each has its own label | #942, #947 |
| T7 | R6 | `CTW-26-0003` has 18 rows in the database and shows 9 milestones: 3 paid, 5 scheduled and 1 paused | #942 |
| T8 | R8 | Each view shows its reading time, and a warning when it is over an hour old | #946, #947, #950 |
| T9 | R9 | Every board state is reached in a test, and the failed state can be tried again | #946, #947, #950 |
| T10 | R10 | No text is missing in six languages, and a person checked paid, paused, cancelled and not known | #949, #953 |
| T11 | R11 | Add and remove a project with the keyboard only. The accessibility run passes at 375 px in both themes | #946, #947, #950 |
| T12 | R12, R13 | Order is kept, also with `request` between two `project` values, a repeated item is dropped, a fifth is left out with a notice, and the API refuses five | #942, #947 |
| T13 | R13 | An ID with commas and one with brackets survive a shared link, Reload and Back | #947 |
| T14 | R12, R13 | A project without an ID, and two with the same ID in one contract, are listed without a tick box. An address with a project and an entity is refused with its message | #942, #950, #952 |
| T15 | R14 | Every row shows for a project with paused, cancelled and replaced milestones. A change that lowers the total shows cancelled money and no cancelled milestone. With every milestone cancelled, the rows read "No milestones left" | #942, #947 |
| T16 | R15 | The list of dates has every milestone of the picture. Two with the same date and state are one mark with the number 2. Cancelled and replaced have different marks. Today is on the scale when every claim date is later | #947 |
| T17 | R16 | At 375 px each fact lists every project, and nothing of the desktop table is missing. The two AdaStat projects can be told apart | #947 |
| T18 | R17 | Change a title, merge a vendor, mark a project as a test and mistype an ID: the same address works each time | #942, #947 |
| T19 | R18 | An open request beside a project: "Not funded yet", no zero, no lane and no sum with the awarded amount | #948 |
| T20 | R18 | The request is enacted and matched: the column offers the funded project in the same place | #948 |
| T21 | R19, R20 | Each sort in both directions, with empty values last, and a stablecoin project last when sorting by ada. Projects approved on the same day are on one page only, and `state=scheduled` includes one that is ready to claim | #942, #950 |
| T22 | R19 | `EX-000-01`, `EX-000-02` and `12345` are not listed | #942 |
| T23 | R21 | Tick two, filter one of them away, reload and go Back: both stay ticked. A fifth is refused and announced | #950 |
| T24 | R22 | A proposer with a grant and a treasury project gets both, apart, and no total covers both | #945, #946 |
| T25 | R23, R24 | A suggested vendor link gives "We do not know…", and a reviewed vendor without projects gives "No earlier award" | #940, #945, #946 |
| T26 | R25 | An unreviewed kind is not in the API. Loading the file twice changes nothing | #941 |
| T27 | R26 | Measure each limit on production, and check the bundle in CI | #942, #947, #949, #950 |
| T28 | R12, R14, R22 | The agent tool gives the same figures, states and reasons as the page, and refuses five | #954 |
| T29 | R1 to R26 | The spec and the boards agree: every requirement has a test, and every state has a board | #939 |

T29 is `test_compare_boards.py`.

## Decisions to confirm

1. **Who reviews the kind of work of a new request.** Lido Nation must name a person before the DRep launch (#949). Until then it is anyone on the reviewers' list, within 3 working days ([spec 941](941-kinds-of-work.md)).
2. **Neutral state badges on the existing pages too** (R7). Without it, one project would be amber on its own page and neutral in a comparison.
3. **"Milestones paid" in place of "milestones completed"** on the proposal, action and entity pages.

Decided on 1 January 2027: the texts for paid, paused and cancelled, the two addresses, and the list of kinds.
