# People and the relationships between entities (#915)

The records behind the network view: which entities are connected, and which people hold a public role at one. This change stores, loads and removes the records. Nothing is shown yet: #918 serves them, [#916](916-entity-relationships.md) collected the first relationships, and #917 collects the people. The rules come from the [spec](../specs/911-entity-directory-views.md).

## Relationships

Migration `1798711200000-EntityRelationships` adds `entity_relationships`. Read a row as a sentence: `entity_id` is the `kind` of `of_entity_id`.

| `kind` | Example |
| --- | --- |
| `investor` | The fund is an investor of the company |
| `subcontractor` | The company is a subcontractor of the vendor |
| `parent` | The holding is the parent of the company |
| `member` | The company is a member of the association |

- Two entities have one record of a kind, whichever way round it is written. So two companies that invested in each other cannot both be recorded.
- `started_on` and `ended_on` are whole days. When a source gives only a year, leave the date out and say so in the evidence.
- `basis`, `recorded_on` and `evidence` work as they do for a proposal tie. The evidence must hold a web address.

They are listed in a dated catalogue file, under the entity that is the `kind` of the other:

```json
"relationships": [
  {
    "kind": "investor",
    "of": "ent_example_company",
    "startedOn": "2026-03-01",
    "basis": "public_record",
    "recordedOn": "2026-12-31",
    "evidence": "Named in the portfolio: https://example.test/portfolio"
  }
]
```

A file goes live through a migration that calls `seedEntityCatalogueWith`, like every catalogue. The import stops, and changes nothing, when it names an unknown entity or turns a stored relationship round.

## People

Migration `1798711300000-EntityPeople` adds four tables:

- **`people`**: a random ID, an address, a name and, when a funded entity is this person, that entity.
- **`person_roles`**: `founder`, `executive_lead`, `board_member` or `proposal_lead` at an entity, with optional dates and a source. A person can hold several.
- **`person_links`**: public links that the person or the entity published, each with its source.
- **`removed_people`**: the ID and the date of a removal, and nothing else. Rows cannot be changed or deleted.

People are not in `entities`, so they are in no directory, search or profile. The public API's database role cannot read these tables. Operators can see them in the CMS, which reads them live, so a removed person is gone there at once.

### The file is private

**Never commit a people file or a real name.** This repository is copied to a public one, and Git keeps deleted lines. Tests use invented names. It is kept and reviewed in a private project ([how](917-entity-people-records.md)).

```json
{
  "people": [
    {
      "id": "per_3f9c1a7be2d04586",
      "slug": "invented-person",
      "name": "Invented Person",
      "links": [
        {
          "url": "https://example.test/invented",
          "basis": "public_record",
          "recordedOn": "2026-12-31",
          "evidence": "Linked from https://example.test/team"
        }
      ],
      "roles": [
        {
          "entityId": "ent_example_company",
          "kind": "founder",
          "basis": "public_record",
          "recordedOn": "2026-12-31",
          "evidence": "Named on https://example.test/team"
        }
      ]
    }
  ]
}
```

- Make an ID with `echo per_$(openssl rand -hex 8)`. It stays after a removal, so it must say nothing about the person.
- Add `entityId` to a person only when that funded entity is the person. It must be of the kind `person`, and no two people can name the same one.
- Any other field is refused, and so is an email address in any text. Photos, home addresses and birth dates have no field, but nothing can detect them inside the evidence, so a reviewer must look.

### Commands

Run them in `backend`, with the `DATABASE_*` settings of the intended database:

```sh
pnpm exec ts-node scripts/people.ts check path/to/people.json
pnpm exec ts-node scripts/people.ts sources path/to/people.json
pnpm exec ts-node scripts/people.ts sample path/to/people.json
pnpm exec ts-node scripts/people.ts import path/to/people.json
pnpm exec ts-node scripts/people.ts remove per_3f9c1a7be2d04586
```

`check`, `sources` and `sample` need no database. `sources` opens every source and reports those that do not name the person and the role. `sample` lists one source in five for a second reader. `import` can run again at any time: a stored person only gains what they lack, and a removed person is skipped.

### Removing or correcting a person

1. Run `remove` on every database that holds the person.
2. Delete the person from the private file and from the history of its project. Its README says how.

An import knows a removed person by the ID alone. **Before adding someone under a new ID, check that they did not ask to be removed.** Database backups keep the record until they expire.

An import never overwrites, so to correct a wrong record, remove the person and import the right record under a new ID.

Do not revert `1798711300000-EntityPeople` on a live database: it also deletes the list of removals.

## Merges

When an entity is merged into another, its relationships and roles move to the entity that stays. Where both have the same one, the entity that stays keeps its own. A relationship between the two is deleted. A later file that still names the entity that went is applied to the one that stays.

A person who was linked to the merged entity is linked to the one that stays, if that is of the kind `person`. Otherwise the link is dropped.
