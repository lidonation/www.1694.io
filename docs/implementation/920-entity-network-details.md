# Details, search, filters and year of the entity network (#920)

What a reader can ask the [network view](919-entity-network-view.md). The rules come from the [spec](../specs/911-entity-directory-views.md).

## Details

A press in the picture opens the nearest node within 12 px. Names in the list, in the search matches and in the details open a node too, so nothing needs a mouse. The picture marks the node and fades what is not linked to it.

From 1024 px the details are beside the picture. Below that they are a sheet of at most 55% of the screen, so the picture stays in view. Both leave the page usable. Focus moves to the title, Escape closes, and focus returns to what opened them, or to the network when that is gone. Details that a shared address opens leave the focus alone.

Filters change none of the facts, and a node that a filter hides still opens, as long as the filters leave something to show. Single awards are read from `GET /entities/:slug/awards` when the details of an entity open. A funding source that is an entity too has its record on its group page, so its details ask for none. If that fails, the other facts stay and the reader can try again.

| Fact                     | Its evidence                                           |
| ------------------------ | ------------------------------------------------------ |
| A single award           | Links to its governance action or proposal             |
| A relationship or a role | Links to its public source, with the day it was read   |
| An entity's totals       | Links to the entity's profile, and the awards below    |
| A funding source's total | The entities it funded, each with its amount and dates |

A funding source's total counts each award once. Its lines can add up to more, because an award of a team is on the line of each member. The details say so.

"Correct or remove this record" opens an email to `hello@1694.io` with the address of the record.

## Search

In the picture a search hides nothing. It moves to the best match: the exact name, then a name that starts with the words, then any other. All matches are listed above the picture. The list shows only the matches and what they are linked to.

## Filters

| Filter         | What stays                                                                                               |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| Kind, profile  | Matching entities, and the funding sources                                                               |
| Funding source | The source, what it funded, and the relationships and roles between those                                |
| Kind of link   | Links of that kind and their nodes, and the funding sources                                              |
| People off     | Everything except people and their roles. An entity that is a person stays                               |
| Year           | Links that started by the end of that year. Sizes and totals stay those of all years, and a note says so |

With a source, a link, a year or undated awards chosen, an entity shows only if it still has a link. The currency is not a filter: it changes sizes only.

## Awards without a date

They are never given a year. Their number is beside the year, each award once, and they stay until the reader switches them off. Relationships and roles without a start date always stay.

## Address

| Setting   | Values                                              | Left out when     |
| --------- | --------------------------------------------------- | ----------------- |
| `node`    | `funder:<source>`, `entity:<slug>`, `person:<slug>` | No details        |
| `source`  | A funding source                                    | All sources       |
| `link`    | `received`, `administered`, `related`, `role`       | All links         |
| `people`  | `off`                                               | People show       |
| `until`   | A year                                              | All years         |
| `undated` | `off`                                               | They are included |

A value that cannot be read is dropped with the directory's notice. So is a node that the network does not have, once the network is read.
