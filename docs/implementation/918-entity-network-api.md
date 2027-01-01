# The whole network in one request (#918)

`GET /entities/network` returns every node and line that the network view draws, so the page does not call the API once for each entity. The rules come from the [spec](../specs/911-entity-directory-views.md). The types are in [`network-view.contract.ts`](../../backend/src/entity-registry/network-view.contract.ts).

No entity can have the address `network`: a catalogue file with one is refused.

## Nodes

| `kind` | `id` | What it is |
| --- | --- | --- |
| `funder` | `funder:<source>` | One of the six award sources. All six are always there |
| `entity` | `entity:<slug>` | An entity that the directory lists. A merged one appears once, under its current address |
| `person` | `person:<slug>` | A person with a public role at one of these entities |

- Intersect, AlphaGrowth, Cardano Builder DAO and Amaru are funding sources, so they have only a `funder` node, with their address and name in `entity`.
- A person who is also a funded entity has only the `entity` node, with `person` on it. Their roles start there.
- An entity without a line is in the reply too, for the list below the picture.

## Links

Every link joins two nodes of the reply.

| `kind` | From, to | What it holds |
| --- | --- | --- |
| `received` | Funder, entity | The number of awards, the totals, the first and last dates |
| `administered` | Cardano Treasury, entity | The number of enacted withdrawals it runs for others, and their dates. Never an amount |
| `related` | Entity, entity | `from` is the `relation` of `to`, with its dates and source |
| `role` | Person, entity | The role, its dates and its source |

The `source` of a relationship, a role or a person's link has who said so (`basis`), the day it was read and the web addresses (`urls`). The rest of our evidence note stays in the database, because nobody checks its words for personal details.

An entity has one `received` link for each source. For the single awards, call `GET /entities/:slug/awards`. `undated` counts the awards without a date, and `notPublished` those without an amount.

## Amounts

Nothing is converted, and two currencies are never added.

- **On a link**, `totals` are those of the same source in `GET /entities/:slug/awards`. Both read the awards through the same code in `EntityAwardsService`.
- **On an entity**, `awardedTotals` is the figure of its card, from the same code as `GET /entities`. It adds the sources in one currency.

The two can differ, because they say different things. An agreement counts on the card with its full value, and on the link with what was paid so far. Wolf PXL has 108,000 USDM on its card, of which 72,000 was paid.

`shared` counts the awards that other entities received too. They are in no total. Project Catalyst is the exception, marked `inTotals`: it does not publish how a team split its amount, so the proposal counts in full for each company, as on their pages. The funder's own `awards` counts every award once. So do its `totals`, `notPublished` and `undated` (#920): one sum for each currency and meaning, and how many awards have no published amount or date. They cover the awards of the entities in the directory, and are absent when the source could not be read.

## When a source cannot be read

The rest still answers. `sources` names each source as `read`, `incomplete` (it failed for some entities) or `unavailable`, with the oldest date its awards were read on. An entity or funder that misses a source names it in `unavailable`. `awardedTotals` is null when the card's figures could not be read.

## What is kept

- **Awards and totals** are kept in the memory of each API pod for five minutes, or one minute when a source is missing. After that, a request gets the older figures and starts a new read behind it, for up to an hour. There is no timer.
- **Entities, relationships and people** are read from the database on every request. So a removed person is gone from the next reply, and a merge or a new entity never gets older figures. The browser may not keep the reply either (`no-store`).

## Size and time

Measured on 31 December 2026 on a laptop, with the test catalogue (174 nodes, 114 links) and a stand-in for the chain:

| What | Measured | Limit |
| --- | --- | --- |
| Compressed reply | 5.5 KB | 40 KB |
| First read, 95th percentile | 520 ms | 2 s |
| From the kept figures, 95th percentile | 65 ms | 500 ms |

A test keeps the reply under 40 KB with 200 invented people. The times on Preview, with the real chain gateway, are not measured yet. The number of database queries does not grow with the number of entities.
