# Entity directory views: table and network (#911)

The [entity directory](https://www.1694.io/en/cardano-treasury-funded-entities) shows cards today. This spec adds a dense table (`?view=table`) and a 2D network of funders, entities, awards and people (`?view=network`). Cards stay the default. Tickets #912 to #921 build it. The API has the table's columns and sorts (#912), and the table is built (#913). The API returns the [whole network](../implementation/918-entity-network-api.md) in one reply (#918), and the page [draws it](../implementation/919-entity-network-view.md) (#919) with [details, a search, filters and a year](../implementation/920-entity-network-details.md) (#920).

**Waiting for approval by Lido Nation:** points 2 and 4 in [Decisions to confirm](#decisions-to-confirm).

## Starting point

Read from the public API on 30 December 2026.

| Fact | Number |
| --- | --- |
| Entities | 173, of which 4 are also funding sources: Intersect, AlphaGrowth, Cardano Builder DAO and Amaru |
| Awards outside Project Catalyst | 165, which make 108 links from a funding source to an entity |
| Entities without such an award | 80. Of these, 49 have a linked Catalyst proposal. Another 3 administer awards. **28 have no link at all** |
| Entities with an ada amount | 68, from ₳21,100 to ₳364,535,731 |
| Entities with a USDM amount | 7, of which one (Sundae Labs) has ada too |
| Awards without a published date | 57 of 165: every Intersect and AlphaGrowth grant |

Catalyst Explorer answered 503 that day, so no Catalyst amount was read.

## Requirements

### Both views

- **R1** `view=table` and `view=network` open the views. Without `view`, the cards show, and they do not change.
- **R2** Changing view keeps the search, kind and profile filters. The page number is dropped.
- **R3** Every amount is in the currency it was awarded in. Nothing is converted, and two currencies are never added.
- **R4** A missing amount reads "Not published" and a missing date "No date". Neither is ever 0 or a guess.
- **R5** When a source cannot be read, it is named and the rest is shown. Saved Catalyst awards show the date they were read.
- **R6** Loading, no match, one source unavailable and failed each have their own state, as on the boards.
- **R7** All text is in the six languages. Both themes use the design tokens.

### Table

- **R8** Columns, in this order: name with logo, kind, awarded, paid out so far, funding sources, actions received, actions administered, proposals, last award, profile status.
- **R9** Each currency has its own line in the awarded and paid cells. An entity that is a funding source reads "On its group page".
- **R10** A row is at least 48 px high, and 50 rows make a page. The API takes the size as `limit`, up to 100, and keeps 24 without it.
- **R11** Name, awarded, paid, actions received, actions administered, proposals and last award can be sorted both ways. Rows without a value come last in both directions.
- **R12** When the table is wider than its box, it scrolls sideways and the name stays in view.
- **R13** Below 768 px a row is a block: name, kind and awarded, with the other figures behind "More figures". Sorting uses the existing sort button.

### Network

- **R14** The picture has the nodes and lines in [What the picture shows](#what-the-picture-shows), and no others.
- **R15** An award an entity received and one it only administers have different lines, words and counts. An administered award is in no amount and no size.
- **R16** Size follows one currency at a time, ada first, in the five steps below. An entity without an amount in that currency is a small ring.
- **R17** The same data gives the same picture on every visit. Choosing a currency changes sizes, never positions.
- **R18** Entities without a link are not in the picture. They are counted and listed below it.
- **R19** The list has every node and link of the picture, and the entities without a link. It is one press away, and it is what a phone opens first.
- **R20** Selecting a node marks it, fades what is not linked to it and opens its details.
- **R21** Everything can be done by keyboard and with a screen reader.
- **R22** The speed limits below are met.

### People

- **R23** A person is shown only for a public role on the list below, with a public source for each role.
- **R24** Only the name, the roles, public links and sources are stored and shown.
- **R25** Each person's details say why they are listed, and how to correct or remove the record.
- **R26** A removed person is gone from the API, the picture and the list, and no later import brings them back.

## Addresses

A value that is not on this list is dropped with the existing notice. Defaults are never written. The canonical address leaves out every new setting, because all views show the same record. The entities API uses the same names for its sorts, directions and currency, with one exception: in the table, `proposals` asks the API for `off-chain-proposals`, because the column shows those alone and the cards' order also counts governance actions.

| Setting | Values | Default | Used by |
| --- | --- | --- | --- |
| `view` | `table`, `network` | cards | all |
| `q`, `kind`, `profile` | as today | none | all |
| `sort` | `name`, `proposals` as today; the table adds `paid`, `received`, `administered`, `last-award` | awarded | cards, table |
| `dir` | `asc`, `desc` | `asc` for a name, otherwise `desc` | table |
| `page` | as today | 1 | cards, table |
| `currency` | a currency in the data other than ada, such as `USDM` | ada | table, network |
| `show` | `picture`, `list` | `picture` from 768 px, `list` below | network |
| `node` | `funder:<source>`, `entity:<slug>`, `person:<slug>` | none | network |
| `source` | a source in `AWARD_SOURCES` | all | network |
| `link` | `received`, `administered`, `related`, `role` | all | network |
| `people` | `off` | shown | network |
| `until` | a year | all years | network |
| `undated` | `off` | included | network |

`currency` sets which amount "awarded" and "paid" sort by, and the size of the nodes. Both amounts still show in every row. A sort that the cards do not have is dropped when a person changes to the cards.

## Table

Use the shared [`Table`](../../frontend/src/components/ui/Table.tsx). Its compact density gives rows of 68 to 92 px, which shows no more entities than today's cards, so add a `dense` density with the 48 px row and the fixed first column. At 1200 px all ten columns fit in English. Longer languages may scroll.

A partial amount says what it leaves out, as on the cards. An entity that is a funding source reads "On its group page" for its funding sources and its last award too, because the API gives neither for it. A cell that is empty because a source could not be read says "Not read yet", not "Not published", "None on record" or "No date". While the table is put in a new order, its rows stay, so that the header keeps the keyboard focus, and the line with the number of entities says that they are loading. There is no control for `currency`: it works from the address, and a line above the table names it.

The phone rows use the table's own `renderCard`. The default would print ten labelled lines for each entity, which is longer than a card.

## What the picture shows

| Node | Shape | Size |
| --- | --- | --- |
| Funding source, one for each in `AWARD_SOURCES` | Rounded square | Fixed. Its awards mix withdrawn, awarded and paid amounts, so a size would mislead |
| Entity | Circle | Five steps, by its total in the chosen currency |
| Entity without an amount in that currency | Small ring | Fixed |
| Person | Diamond | Fixed |

| Line | Style | Joins |
| --- | --- | --- |
| Received awards | Solid | A funding source and the entity that got the money. One line for each source, however many awards |
| Administers awards for others | Dashed | The Cardano Treasury and the organisation that runs the programme |
| Related entities | Dash and dot | Two entities: investor, subcontractor, parent or member. The details give the direction in words |
| Public role | Dotted | A person and an entity |

Colour repeats what the shape and the line style say, and never adds a meaning of its own.

**An entity that is also a funding source is one node.** Intersect, AlphaGrowth, Cardano Builder DAO and Amaru are drawn as funding sources. `GET /entities/:slug/awards` answers `on group page` for them, so `GET /entities/network` reads their lines to the Cardano Treasury from `entity_governance_actions.role`. Without that, the picture has no administered line. An administered award counts once it is enacted, so the number can be lower than "actions administered" in the table.

**An entity that is a person** is drawn once, as an entity. The person's roles start from that node.

### Size

| Step | Total in the chosen currency |
| --- | --- |
| 1 | Under 100,000 |
| 2 | 100,000 to under 1 million |
| 3 | 1 million to under 10 million |
| 4 | 10 million to under 100 million |
| 5 | 100 million or more |

- Steps are used because the largest ada total is 17,000 times the smallest. With areas in proportion, either Input Output fills the screen or most entities are too small to see.
- Every currency uses the same steps in its own units. The legend says that equal sizes in two currencies are not equal in value.
- The total is `awardedTotals`, the figure that the card and the profile show, so one entity has one number everywhere. It is not the sum of its lines: a Catalyst line says what was received, and the total counts what was awarded.
- An award that several entities received is in no total, as on the profile. Its line is marked "shared".
- **Project Catalyst does not publish how a team's proposal is split.** The profile counts the whole amount for each company, so the network does too, and marks the line "Split not published". A funder's own total counts each proposal once and is never the sum of its lines.

### Layout and movement

- Each funding source has a fixed place. The others start from a place worked out from their ID, so a new entity moves its neighbours and not the whole picture.
- The layout is finished before the picture appears, so nothing drifts. Zooming takes 200 ms, or no time for someone who asks for reduced motion.
- The buttons zoom in, zoom out and return to the start. A mouse wheel zooms only with Ctrl or ⌘, and a phone needs two fingers, so the page can always be scrolled past the picture.
- A dragged node stays where it is put until the start button is pressed or the page is reloaded.
- Labels go to funding sources first, then to the largest entities. A label that would cover another is hidden, and zooming in shows more.
- A press picks the nearest node within 12 px, so a small node still has a 24 px target.

### Filters

The search moves to the entity or person it finds. Kind and profile remove entities, and funding sources stay. `until` hides links that start after that year. Sizes and totals stay those of all years, and the control says so, because a line has only its first and last date. Undated awards are counted beside the year and stay in unless the reader leaves them out. They are never given a year.

### States

| Case | What shows |
| --- | --- |
| Entity without a link | A chip under the picture, "28 entities have no award or link on record", and a group in the list. Its details say "No award on record", never "₳0" |
| No match | The directory's existing message and reset button |
| Catalyst down, saved copy exists | Everything, with "Project Catalyst awards are from our saved copy, read (date)" |
| Catalyst down, nothing saved | A warning. The Catalyst node stays without lines, and the entities that depend on it are counted, not drawn |
| The request fails | The existing error with "Try again" |

### Details

They open beside the picture from 1024 px and as a sheet from the bottom below that. The sheet leaves the picture in view. Focus moves in, Escape closes, and focus returns to where it was. Every fact links to its source. An entity shows each currency on its own line with no sum.

### Keyboard and screen reader

The picture is one focus stop with a name that says what it holds and that the list has the same facts. Arrow keys pan, plus and minus zoom, and 0 returns to the start. Nodes are not focus stops, because hundreds of them would trap a keyboard user. A node is opened from the search or the list, and both open the same details.

## People

**Roles:** founder, executive lead (such as chief executive or chief technology officer), board member, and proposal lead named in an enacted proposal. One person can hold several, each with its own source and dates.

**Not listed:** other staff, advisers, people known only by a first name, and names found only in an invoice, agreement or social media post. A pseudonym is never joined to a legal name. Two records are joined only when a source says that they are the same person.

**Shown:** the name as the person publishes it, the role, published dates, the source, the day it was read, and public links that they or the entity published. No photo, email address, home address or birth date.

**Why they are listed**, in the details: "The company or an enacted proposal names them in this role."

People are not in the public API (`/v1`) or in the agent tools. That needs its own decision.

**Removal:**

1. "Correct or remove this record" opens an email to `hello@1694.io` with the record's address filled in. No reason is asked for.
2. The person and their roles are deleted. The database keeps only the record's ID and the date, so that an import skips it.
3. The API's saved copy is cleared at the same time.

**Names must stay out of this repository.** `dev` and `main` are copied to a public GitHub repository, and Git keeps deleted lines. A name in a catalogue file could never be fully removed. So the people file lives in private storage, is reviewed there, and is imported with checks as strict as those of the other catalogue files ([how](../implementation/915-people-and-relationships.md)). #915 and #917 planned a file in the repository, so they changed. Tests use invented names.

## How it is drawn

Use `d3-force` for the positions, and draw SVG with React. Moving, zooming and dragging are about 100 lines of our own (`panZoom.ts` and `NetworkPicture.tsx`). This spec first chose `d3-zoom` and `d3-drag` for that. Built with them, the view added about 35 KB, over the limit below, because `d3-zoom` also loads animation and colour code that the picture does not use.

| Candidate | Size, gzip | Licence | Accessibility | Result |
| --- | --- | --- | --- | --- |
| `d3-force` 3.0.1 | 5 KB | ISC | SVG in the page: real text, design tokens, both themes | **Chosen** |
| The same with `d3-zoom` 3.0.1 and `d3-drag` 3.0.1 | 23 KB | ISC | The same | Chosen at first. Too large with our own code |
| `react-force-graph-2d` 1.29.4 | 84 KB | MIT | Canvas: nothing to read, colours set by hand | Too large for less |
| `@xyflow/react` 13.1.0 | 87 KB | MIT | HTML nodes with focus | Made for editing diagrams, and has no layout |
| `sigma` 4.1.4 with `graphology` and its layout | 119 KB | MIT | WebGL canvas | Made for many thousands of nodes |
| `cytoscape` 3.35.1 | 144 KB | MIT | Canvas | Too large |
| `vis-network` 10.3.19 | 156 KB | Apache-2.0 or MIT | Canvas | Too large |

Sizes are minified bundles made with esbuild on 30 December 2026, without React. All six allow our use. None is a beta or a commercial package, so the [stack decisions](07-release2-stack-decisions.md) allow each of them.

## Speed limits

| What | Limit | Measured on a trial |
| --- | --- | --- |
| `GET /entities/network`, compressed | 40 KB | 7 KB with today's data, 12 KB with 200 people. The [built reply](../implementation/918-entity-network-api.md#size-and-time) is under the limit too |
| The same request, 95th percentile at the server | 500 ms from the saved copy, 2 s when it is built | 65 ms and 520 ms on a laptop, with the test catalogue and a stand-in for the chain. Not measured on Preview yet |
| JavaScript added to the network view | 30 KB compressed | 25 KB as built (#919, #920), with the worker. `pnpm test:entity-network-bundle` keeps the limit |
| JavaScript added to the cards and the table | 0 KB of drawing code | 0 KB as built (#919), kept by the same check |
| Positions ready after the data arrives | 2.5 s | 2.0 s |
| Longest block of the page | 200 ms | Drawing took 124 ms |
| A frame while panning, 95th percentile | 40 ms | 35 ms |

The last three are for 375 nodes and 497 links: today's data with 200 invented people. They were measured in headless Chromium at 375 px with the processor slowed four times. That stands for a mid-range phone and is not one. #921 repeats them on a real phone.

Working out the positions took 2 s on the slowed processor, so it runs in a Web Worker, with 120 steps. On the page itself it would freeze the phone. The list shows at once and does not wait for it.

## Boards

In Penpot, [1694.io — 44 Entity directory views](https://penpot.2lovelaces.io/?screen=workspace&team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471). Entity names and figures are real. People and the two "Sample" companies are invented. No Catalyst amount is included. [About these boards](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=0cb76802-3667-5082-a05b-b00e57bcbe5a&section=interactions&frame-id=b5426562-efa9-564b-a445-d4f66bf5d2c2) has the details.

| Board | Desktop, 1440 px | Phone, 375 px |
| --- | --- | --- |
| Table | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=2bc2caa2-59b9-5c28-aef4-12f8ae6c807d), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=07fd23c6-89f2-591b-9dc6-3d23d820eee2) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=7da9f2e7-7d7b-5aac-a641-4c198220087f), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=54c11871-08a9-5990-b672-6222d9e750bc) |
| Table, loading | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=ed189179-89c2-5cd1-aa6f-2ea6f3204b0d), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=33246d95-a55a-5263-9f9f-8fb8949ebf01) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=1f849306-bbba-59b1-9488-ead03b0ea6a7), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=e20d2431-6614-5072-8dc8-ae5fd339a0e9) |
| Table, no match | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=8f7ea833-ce71-5a05-b5ba-03cf49a7425c), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=dbdf8652-997e-5e20-a622-6d14dfd22fc4) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=59f28ffa-0b6d-5ee1-84b9-d22380c7ef3a), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=b1709f44-f127-5a89-b56b-058e3666bc2a) |
| Table, one source unavailable | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=fabd5e9c-71f1-5c22-8d8f-65d3538b4749), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=3e605fb1-8899-578d-8813-ec40c402e1d1) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=4edfac13-4dec-52a3-8bf5-9b676efc9c2d), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=c2dde269-85a4-56da-acf2-66cdfe5ea547&section=interactions&frame-id=2ca723dc-c60c-5766-989d-454e7288e3ff) |
| Network, picture | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=77f51406-f28f-523c-adc8-ac98a2eb0a42), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=338b1d5b-ff52-5d4f-8d76-545a29f70851) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=980e4302-c602-51b2-b88b-629f6a864e9a), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=d57f6156-dbb5-554f-b84d-d5a16a427a0b) |
| Network, list | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=35f80c9a-e00a-5eef-98fa-674f16b69e59), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=ae14b429-a1ea-5116-8370-7ab5a64a31e7) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=5045c007-c47c-5622-9801-7c4d54569b21), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=abdd015e-d6c9-5c68-926d-d3fe79e61dff) |
| Sized by USDM | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=4dc024f5-d2de-583c-9e5c-6b8c95fa7603), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=5e8227b5-e21f-5b6e-a72c-797ea2c1953d) | – |
| Entity selected, with two currencies | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=133d1df0-cf17-5fac-99ad-dcd9111360f0), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=58cb58bd-67a6-5ac5-b887-ba773a915512) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=0d11441d-83a9-5a8e-a27e-c08c1a9a1d87), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=63c33fa2-6a94-57db-8f13-43f5c3ad72ab) |
| Person selected, with two roles | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=65db406f-3658-5500-ab2e-504451143923), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=969d1561-6f86-5eae-9c40-ebc3337ca904) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=ec4ca7e8-0cc0-5dc5-a609-b8f8f2d5c564), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=569da880-f92a-5308-9079-c6bc43c43572) |
| Entity without a link selected | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=b68b9baf-1603-5360-9ea1-f235f4726134), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=b10ee14b-d609-5022-a244-de87bb055927) | – |
| Network, loading | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=7dd3e44d-48ce-5bf1-8e7c-d4ae9a1026a6), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=c9461ffd-f22c-5702-a894-66d8a073a8be) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=a9c2315f-aaef-5c0c-bbb7-f9a1a5c6b561), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=64755019-6580-5929-96f1-d204f72dc6d7) |
| Network, no match | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=2e86b178-29a2-56c0-b4e2-e01fe0f8d538), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=0351e2a5-981a-59b8-8ba0-f84792237e52) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=6cb16fec-2900-5165-9f94-81e207be0062), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=315585e8-a8fe-51ca-b2a3-f6cab0195c37) |
| Network, one source unavailable | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=f2435a08-588c-5f36-a904-29c426638065), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=fd031004-5f12-5254-b309-b0b647f083bf) | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=32863c83-2dc1-5cf3-8b5d-5b1c7d10fa8f), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=7746be42-c8f3-5453-863c-6b35e20bf329&section=interactions&frame-id=441528d8-7e97-5d08-ba67-47f360bb4b1a) |
| Network could not load | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=b215ac27-0d8d-5103-9dba-fad3e676d2c6), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=70d80604-3046-5a16-86a9-3a920fc99b83&section=interactions&frame-id=ee58975a-523d-55b4-aa23-f6bf6925b765) | – |
| Nodes, lines and sizes | [light](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=0cb76802-3667-5082-a05b-b00e57bcbe5a&section=interactions&frame-id=72bef230-39da-59ff-a076-f3d05b86ac81), [dark](https://penpot.2lovelaces.io/?screen=viewer&file-id=e71c201e-cb2c-8162-8009-2cc35d36e471&page-id=0cb76802-3667-5082-a05b-b00e57bcbe5a&section=interactions&frame-id=948c1ef2-4640-51ec-a648-1128364a3ebd) | – |

## Test cases

| Test | Requirement | Case | Ticket |
| --- | --- | --- | --- |
| T1 | R1, R2 | Open each address directly, change view, go back and reload. Search and filters stay | #913, #919 |
| T2 | R1 | A setting that is not in the address table is dropped with the notice | #913, #920 |
| T3 | R3, R9 | Sundae Labs shows ₳70,000 and 791,390.75 USDM in the table and the details, and no sum | #912, #913, #920 |
| T4 | R4 | An entity with only undated awards reads "No date", and one without an amount "Not published" | #912, #913 |
| T5 | R5, R6 | Catalyst down, with and without a saved copy | #914, #918, #919 |
| T6 | R8, R10, R11 | Each sort in both directions, with empty values last, and the page limit | #912, #913 |
| T7 | R12, R13 | The name stays in view while the table scrolls. At 375 px the page never scrolls sideways | #913 |
| T8 | R15 | Intersect's received and administered actions are two lines with two counts, and neither changes a size | #918, #919 |
| T9 | R16, R17 | Sizes just below and at each step, in ada and USDM, and a ring for neither. Positions stay when the currency changes | #919 |
| T10 | R17 | The same data in another order gives the same positions, all inside the picture | #919 |
| T11 | R14, R18, R19 | The list holds every node and line of the picture, and the entities without a link | #918, #919 |
| T12 | R3, R16 | For every entity, the network, card, table and profile totals are equal | #918, #921 |
| T13 | R15, R16 | A shared award is in no total. A Catalyst proposal linked to two companies is marked on both and counted once for the funder | #914, #918 |
| T14 | R20, R21 | Open the details from the list by keyboard, press Escape, and focus returns | #920 |
| T15 | R21 | The accessibility run passes in both themes, and with reduced motion nothing moves | #919 |
| T16 | R23, R24 | A role without a source, or with a field that is not allowed, is refused | #915 |
| T17 | R25, R26 | Remove a person with two roles. They are gone from the API, and the next import does not bring them back | #915, #917, #918 |
| T18 | R22 | A bundle check for the cards and the network, and the other limits on Preview | #918, #919, #921 |
| T19 | R7 | All six languages, with no cut-off text in the headings and the legend | #921 |

## Decisions to confirm

1. **People stay out of the repository.** This changes how #915 and #917 store and review them. Confirmed for #915 and #917 on 31 December 2026. The records are in the private GitLab project `voltaire/entity-people`.
2. **Catalyst amounts count in full for each company of a team**, as on the profile. #918 says to leave them out of the node's total. That would give the same entity two different totals, so the API counts them in full and marks them.
3. **The removal contact is `hello@1694.io`**, with the wording above. Approved for Lido Nation on 31 December 2026 (#917).
4. **The roles that count as public** are founder, executive lead, board member and proposal lead.
