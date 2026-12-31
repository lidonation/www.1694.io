# An entity's code, apps and the awards behind them (#886)

The record of which code and apps belong to an entity, and which award paid for each. The rest of the Body of work tab reads from it. This change stores and loads the records; nothing is shown yet.

## Tables

Migration `1798452000000-EntityWorkRecords` adds:

- **`entity_work_items`**: one row per entity and piece of work. `kind` and `ref` name it:

  | `kind`                | `ref`                                                                    | Example            |
  | --------------------- | ------------------------------------------------------------------------ | ------------------ |
  | `github_organisation` | The name in the GitHub address                                           | `txpipe`           |
  | `github_repository`   | `owner/name`                                                             | `pragma-org/amaru` |
  | `leaderboard_app`     | The app's `label` in cardano.org's `tx-stats.json`, not its display name | `sundaeswap`       |

  GitHub ignores case, so GitHub names are stored in lower case.

- **`entity_work_left_out`**: repositories an organisation holds that do not count as its work, each with a reason. One file cannot both list and leave out a repository. Across files, a repository listed on its own counts.
- **`entity_work_not_found`** (#893, migration `1798583000000-EntityWorkNotFound`): we looked and found nothing. One row per entity and `work_type`, `code` or `leaderboard_app`, with the date and where we looked. No row and no work means that nobody has looked.
- **`entity_work_links`**: one work item joined to one award, `suggested` or `confirmed`. The database refuses a confirmed link without `reviewer` and `reviewed_on`, and a suggested link with either.

Items and links carry `basis`, `recorded_on` and `evidence`, as a proposal tie does.

## Naming an award

`network`, `award_source` and `award_id`:

| `award_source`                                         | `award_id`                                   | The entity holds it when                                                     |
| ------------------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------- |
| `cardano_treasury`                                     | The governance action, `hash#index`          | It is tied to the action as recipient. An administrator did not receive it.  |
| A funding group's slug, such as `intersect` or `amaru` | The proposal ID in the entity's proposal tie | It has that proposal tie                                                     |
| `project_catalyst`                                     | The Catalyst Explorer proposal ID            | The ID is listed for the entity in `data/catalyst-proposals-2026-12-28.json` |

Catalyst Explorer is read live and an import runs during a deploy, so the import never calls it. To link a proposal that an entity holds only through its Catalyst Explorer group, list its ID for the entity in the Catalyst file as well. A proposal reached both ways is counted once. Keep an ID in the Catalyst file while a catalogue links to it: a new database imports every catalogue again and stops when the ID is gone.

A tie that a reviewer made on the live site is not in Preview or in a new database. A catalogue that links work to such an award must list the tie too, or its import stops there.

Holding a proposal does not mean it was funded. The reader of awards decides that.

## Shared work

Work held by two entities is accepted only when it is marked `shared` on both. A repository also counts as held by an entity that holds its organisation, unless that entity leaves the repository out.

A reader must treat a repository as shared when any entity's record of it is shared, including when it reaches the repository through an organisation. Its commits are never credited to one entity.

The repositories each entity holds, without forks and those it leaves out, are worked out every day in `entity_work_repositories` ([GitHub activity](../specs/888-github-activity.md)).

The figures of a leaderboard app are read every day into `app_leaderboard_figures` ([App transactions and rank](../specs/889-app-leaderboard.md)).

## In a catalogue file

Each entity may have a `work` list. It may also have a `nothingFound` list, described below. Catalogues without them load as before, with the same checksum.

```json
"work": [
  {
    "kind": "github_organisation",
    "ref": "example",
    "basis": "public_record",
    "recordedOn": "2026-12-29",
    "evidence": "https://example.com links to github.com/example",
    "leftOut": [{ "repository": "a-fork", "reason": "Fork", "recordedOn": "2026-12-29" }]
  },
  {
    "kind": "github_repository",
    "ref": "pragma-org/amaru",
    "shared": true,
    "basis": "public_record",
    "recordedOn": "2026-12-29",
    "evidence": "https://example.com/team names it",
    "awards": [
      {
        "network": "mainnet",
        "awardSource": "amaru",
        "awardId": "the-proposal-id",
        "status": "confirmed",
        "reviewer": "Who checked it",
        "reviewedOn": "2026-12-30",
        "basis": "public_record",
        "recordedOn": "2026-12-29",
        "evidence": "https://example.com/report names the repository"
      }
    ]
  }
]
```

An entity can also say that nothing was found, separately for code and for leaderboard apps:

```json
"nothingFound": [
  {
    "type": "leaderboard_app",
    "recordedOn": "2026-12-30",
    "lookedIn": "cardano.org's lists of apps by transactions"
  }
]
```

- One file cannot give an entity both work and "nothing found" of the same type.
- Work in a later file replaces "nothing found" of its type. Once there is work, "nothing found" in a later file is ignored.
- A later search that still finds nothing updates the date and where we looked. An earlier one changes nothing.

To link an award to one repository of a listed organisation, list that repository as an item too.

This repository is public, so a reviewer's name in a catalogue file is public.

A new file goes live through a migration that calls `seedEntityCatalogueWith`, like every catalogue. A later file can add records, mark an item shared and confirm a suggested link, which then takes the new file's evidence. It never unmarks, unconfirms or deletes. Removing a wrong record needs a migration, and a migration that deletes ties must delete the links to those awards too.

An import stops, and changes nothing, when work held by two entities is not marked shared or a link names an award the entity does not hold.

## Suggested links of 30 December 2026 (#894)

[`entity-work-awards-2026-12-30.json`](../../backend/src/entity-registry/data/entity-work-awards-2026-12-30.json) suggests 51 links for 15 entities, for treasury withdrawals and Amaru only. A link is there when the award's title or document names the repository or its product. Nobody has confirmed any of them. The file also lists four treasury ties that a reviewer made on the live site, so that a new database accepts the links. To confirm one, list it in a new file as `confirmed`, with the reviewer and the date.

## With the reviewer tools

- Removing an entity's action or proposal tie also removes the links to that award. A later import does not bring them back while the tie is gone. If a reviewer makes the tie again, list the links in a new file.
- Merging two entities moves their work, links and left-out repositories. "Nothing found" stays only when neither has work of that type, with the later of two dates. The work, or "nothing found", that an import has for an entry that was merged goes to the entry that stays. An action, proposal, group or DRep tie for a merged entry still stops the import, so list it under the entry that stays. If both had the same link, a confirmed one is kept over a suggested one. If both were tied to the same action, a recipient tie is kept over an administrator tie.
- Approving a manager's request ([#892](../specs/892-suggest-work.md)) adds the work and a confirmed link, with basis `lido_nation` and the reviewer's stake address. When another entity holds the same work, both are marked shared.
- Approving a report about a wrong link removes it, and keeps the work. A later import does not bring that link back. Only an approved request can.

## The records of 30 December 2026 (#893)

[`entity-work-2026-12-30.json`](../../backend/src/entity-registry/data/entity-work-2026-12-30.json) answers for all 173 entities, loaded by migration `1798585200000-EntityWorkCatalogue`. It links no work to an award; that is #894.

- **What counts as proof.** The company points to the GitHub organisation, or the organisation points back to the company. A matching name alone is not enough. For an app, cardano.org or the registries behind its leaderboard give the company's address.
- **Nothing found** also covers an organisation that holds no public repository of its own, only forks or none. `lookedIn` names it.
- **Forks are not listed.** The daily job leaves them out by itself. Only repositories made to test something are in `leftOut`.
- **Companies that mostly do other work.** For Ledger, Obsidian Systems, Protofire, Tweag and Vacuumlabs only the Cardano repositories are listed, one by one. Their organisations hold about 1,000 other repositories, which would hide the Cardano work and take the daily job over GitHub's limit of 5,000 requests an hour. Eternl's code is in the organisation of its maker, Tastenkunst, so it is listed the same way. A new Cardano repository of these companies needs a new file.
- **Request limit.** The listed organisations hold about 3,000 repositories. On 30 December 2026 reading them once took an estimated 4,300 to 4,500 requests, so there is little room for more large organisations.
- **Ledger's `app-cardano`** is a fork on GitHub, so the daily job does not read its activity.
