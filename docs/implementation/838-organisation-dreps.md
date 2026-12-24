# Which DReps are organisations (#838)

On-chain DRep metadata has no field that says whether a DRep is a person or an organisation. 1694.io keeps that fact in its own entity records: an entity is linked to a DRep ID on one network in `entity_dreps`. A DRep with no link is treated as a person. Nothing is inferred from a name.

## When a DRep may be linked

A public source the organisation controls must give the DRep ID itself. These are not enough on their own:

- a matching name, because anyone can register a DRep under any name;
- metadata hosted on the organisation's site, because any registration can point to the same file.

## What a link stores

Migration `1798200838000-EntityDRepLinks` adds `basis` (`public_record` or `lido_nation`), `recorded_on` and `evidence`, all required. It also makes a DRep belong to one entity per network, so the public record can name one. IDs are stored in CIP-129 form.

`readDRepEntity` accepts an ID in any spelling and reads one network. `GET /dreps/:voterId/voter` returns the result as `entity: { slug, name, kind }`, and leaves the key out when there is no link. If the lookup fails, the DRep is still served without it and a warning is logged.

The DRep page uses `entity` twice: its structured data becomes an `Organization` for every kind except `person`, and its Profile tab links to the entity page. The entity page links to every DRep linked to it on this network.

## Links in the catalogue

Migration `1798200839000-EntityDRepCatalogue` imports `drep-links-2026-12-24.json`. Lido Nation was already linked. The file adds:

| Entity             | Source that gives the ID                                            |
| ------------------ | ------------------------------------------------------------------- |
| Cardano Foundation | Its own account on the Cardano Forum, and its own GitHub repository |
| Gero               | Its wallet source, in the GitHub organisation its site links to     |
| Gimbalabs          | Its project archive, in the GitHub organisation its site links to   |

Checked on 24 December 2026 and left out:

- **AdaStat:** the repository gives the ID, but describes the founder in the first person, so it may be a personal DRep.
- **SIDAN Lab:** a repository gives the ID, but the organisation's site does not link to that GitHub account.
- **Eternl, Liqwid, MAYZ, Olympus Insights, IAGON:** they host the DRep's metadata, but no source found gives the ID.

A reviewer can link any of these later.

## Reviewer routes

Both need the reviewer guard, which answers 404 to everyone else.

- `POST /entity-review/entities/:entityId/dreps` with `{ drepId, statement, evidenceUrl }`. The evidence address must be `https`. 404 when the network has no such DRep, 409 when it is already linked, 503 when the gateway cannot answer.
- `POST /entity-review/entities/:entityId/dreps/:drepId/unlink` with `{ reason }`. Like linking, it takes the ID in either spelling.

Each writes a public Record entry (`drep_linked`, `drep_unlinked`) and a private audit row in the same transaction. The evidence is shown to reviewers only. A later catalogue import does not restore a link a reviewer removed. Merging two entities moves the link with its evidence.

Managers get no message about a link: that would need new email wording in six languages, which the ticket does not ask for. The change is in the public Record.

## After release

Check that the Cardano Foundation's DRep page and entity page lead to each other.
