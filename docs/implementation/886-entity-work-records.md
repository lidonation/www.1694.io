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

Each entity may have a `work` list. Catalogues without one load as before, with the same checksum.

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

To link an award to one repository of a listed organisation, list that repository as an item too.

This repository is public, so a reviewer's name in a catalogue file is public.

A new file goes live through a migration that calls `seedEntityCatalogueWith`, like every catalogue. A later file can add records, mark an item shared and confirm a suggested link, which then takes the new file's evidence. It never unmarks, unconfirms or deletes. Removing a wrong record needs a migration, and a migration that deletes ties must delete the links to those awards too.

An import stops, and changes nothing, when work held by two entities is not marked shared or a link names an award the entity does not hold.

## With the reviewer tools

- Removing an entity's action or proposal tie also removes the links to that award. A later import does not bring them back while the tie is gone. If a reviewer makes the tie again, list the links in a new file.
- Merging two entities moves their work, links and left-out repositories. If both had the same link, a confirmed one is kept over a suggested one. If both were tied to the same action, a recipient tie is kept over an administrator tie.
- Approving a manager's request ([#892](../specs/892-suggest-work.md)) adds the work and a confirmed link, with basis `lido_nation` and the reviewer's stake address. When another entity holds the same work, both are marked shared.
- Approving a report about a wrong link removes it, and keeps the work. A later import does not bring that link back. Only an approved request can.
