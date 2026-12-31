# Entity catalogue v2: entities for verifiable off-chain grantees and proposers

## Problem

The Cardano Entities directory lists 18 entities. Only 4 come from the committed catalogue, `public-record-2026-11-19.json`. The other 14 were imported on 17 December 2026 with `backend/scripts/seed-entities.ts` from a file that was never committed, so a fresh database does not reproduce production.

Every live entity is tied only by treasury withdrawal actions. No entity is tied to an off-chain proposal. As a result, organisations that appear only in Intersect's grant rounds, budget submissions or Paid Open Source Model rows have no page; Lido Nation is one of them.

Two code gaps keep off-chain ties from working:

1. The profile resolves a proposal tie only against stored funding-cycle rows. Ekklesia and Intersect-module budget proposals that were never enacted live in `budget_upstream_proposal`, so a tie to one of them makes the profile fail with 503.
2. The profile and funds join ties on the bare group slug (`intersect`), while the proposal page looks the entity up by `group/<group>/cycle/<cycle>`. A tie can satisfy only one of them.

The seeder also skips an existing entity completely, so it cannot add new ties to the 18 live entities.

## Decisions (21 December 2026)

- An entity is created only for an organisation or open-source project with a public website or Catalyst Explorer group that names it. Its own budget proposal citing the domain also counts when the site blocks automated checks.
- People known only by a first name and initial, city hubs, events and project names used as vendor names get no entity. Aliases and project names map to an existing entity, for example "zkFold ZK Rollup" to zkFold and "Tastenkunst GmbH" to Eternl.
- A proposal with two named proposers ("2 Lovelaces & Lido Nation") is tied to both.
- The catalogue goes live through a migration that runs on deploy. Nobody runs the seed script against production.

## Behaviour

### Catalogue

`backend/src/entity-registry/data/public-record-2026-12-21.json`, version `entities-2026-12-21-v2`:

- It holds all 18 live entities, rebuilt from the live profile and governance-action listings read on 21 December 2026, with the same ids, slugs, kinds, details, logos and action ties.
- Action roles follow migration `1797001008000-EntityTieRoles`: ties held by Intersect, AlphaGrowth and Cardano Builder DAO are `administrator`, except Intersect's five own-budget actions.
- It adds one entity for each verified organisation, with `name` and `website` details whose evidence says how the organisation was verified.
- Each off-chain proposal row is tied to the entity named as its vendor or proposer: `proposalSource` is the group slug (`intersect`) and `proposalId` is the row id shown on 1694.io, the stored row id or the canonical Ekklesia id (`module_proposal_id ?? ballot_proposal_id`).

### Seeder

`seedEntityCatalogue` keeps its version and checksum guard and never changes an existing entity's identity, details, status or record. For an entity that already exists, it now adds the catalogue's action, proposal, group and DRep ties that are missing (`ON CONFLICT DO NOTHING`). It never removes a tie. It reports `{ created, tiesAdded }`.

`seedEntityCatalogueWith(manager, input)` runs the same import inside an existing transaction, so a migration can call it.

### Migration

`EntityCatalogueV21797001110000` imports the v2 catalogue with `seedEntityCatalogueWith`. On production it creates the new entities and adds ties to the existing ones. On a fresh database it creates everything. Re-running it is a no-op.

### Profile

When a proposal tie matches no stored cycle row, the profile resolves it through `SyncedProposalsReader`: the proposal's single membership in that group, its cycle (`FundingGroupsService.findCycle`), and the projected row whose id, module id or Ekklesia id equals the tie. Title, group, cycle and status come from that row and cycle, just as on the proposal page. A tie that still resolves to anything other than exactly one row keeps the existing 503.

### Proposal page attribution

`readProposalEntity` accepts several sources. The proposal page passes the group slug and `group/<group>/cycle/<cycle>`, so ties made by the catalogue and by reviewers both name the entity.

### Orion Fund correction (29 December 2026)

Governance action `8807e3ce…bfd6#0` was tied to the Cardano Foundation as recipient. `data/orion-fund-2026-12-29.json` adds Draper Dragon, which runs the fund, as the recipient. Migration `1798570800000-OrionFundEntity` makes the Foundation's tie `administrator`, the role the fund's FAQ gives it. No other action on mainnet names Draper Dragon in its title.

### Catalyst groups

`catalyst-groups.ts` adds the Catalyst Explorer group of every new entity whose group was matched by name, with the group's id, slug and website as evidence.

### Catalyst audit (28 December 2026)

All 11,528 proposals on Catalyst Explorer were compared with the 164 entities. Few teams have a group there, so an entity can also be linked proposal by proposal, in [`packages/catalyst`](../../packages/catalyst/README.md). A proposal is linked when one of these holds, recorded as its `basis`:

- `profile`: a Catalyst profile in the entity's own name is on the team, as proposer or co-proposer.
- `title`: the title names the entity, or an earlier or short name of it, and one of its people proposed it.
- `website`: the text on Catalyst Explorer or projectcatalyst.io cites the entity's website and one of its people proposed it.
- `summary`: the summary names the entity as the one doing the work and one of its people proposed it.
- `group`: one of its people proposed it and a Catalyst Explorer group of the same people holds it, though that group is not linked as a whole.
- `team`: one of its people proposed it and the same team account is on another linked proposal that names the entity.

Darlington confirmed three links that names alone do not show: ENCOINS is zkFold's earlier work, the Catalyst profile "Catalyst Rider" is WingRiders' team account, and Splash Labs is the former Spectrum Labs (ErgoDex) team.

A shared name alone links nothing (Lava Network is not Lava), and neither do courses, integrations or marketing by others that only mention an entity. Ikigai Technologies is linked proposal by proposal, because half of its Catalyst Explorer group is other teams' work. Six more groups were linked: Atrium Lab, TapTools, NEWM, snek, SWARM and Clear Contracts (Clarity). Only the ids are used at run time; titles and amounts are still read live.

### Logos (approved 21 December 2026)

66 of the new entities get their official logo, unaltered, as a 256 px PNG at `/images/funding-groups/<slug>-0.png`: the image of their Catalyst Explorer group, else the site's apple-touch-icon, icon or a 48 px or larger favicon. Page banners, framework placeholder icons and icons under 48 px are not used; those entities keep the initials tile. A white logo on transparency is shown on the fixed dark plate. Each id is added to `PUBLIC_RECORD_LOGO_ENTITIES`.

### INDEX:80 as a second source (21 December 2026)

The INDEX:80 registry (snapshot `index80-0008.json`, https://index80.com/registry/) is matched to every organisation by name and website domain. Most INDEX:80 listings are themselves marked `review` or `discovered`, so a listing alone verifies nothing. It is used to find an organisation's website, which then passes the same check as the rest, or, when the site blocks automated checks, to confirm the domain of the organisation that the proposal data names. This promotes Se7en Labs (se7enlabs.com), Olympus Insights (oli-tutor.com), Vellum Labs (cexplorer.io) and Hosky (hosky.io): 104 entities and 201 proposal ties in all.

### INDEX:80 treasury-funded projects (21 December 2026)

The 25 projects that INDEX:80 marks as treasury-funded and that no entity covered, mostly Project Catalyst grantees, are added after a website check: 24 new entities, and Ada Handle mapped to Kora Labs. Products are named as INDEX:80 lists them, except Open DJED, which is filed under its maker, Artifi Labs. They hold no off-chain proposal ties; their funding history comes from their Catalyst Explorer group, which the profile reads live. A group is linked only when its website domain is the entity's own (Kora Labs: the $handle group, whose site is Ada Handle's). 18 of them have a logo. v2 had already been merged and its migration pins its checksum, so these go in a new version, `public-record-2026-12-21-v3.json` (`entities-2026-12-21-v3`), which repeats v2 unchanged and adds the 24. Migration `1797001111000-EntityCatalogueV3` imports it on deploy. The catalogue then holds 128 entities.

### Logo backfill (22 December 2026)

Production imported v2 before most of its logos were committed, and a catalogue import never changes an existing entity's details, so 64 approved logos never reached the database. Migration `1797001112000-EntityCatalogueLogos` reads the v3 catalogue and adds a logo only to an entity that has none, recording "Logo added from the public record" in its history. A logo already published, from the catalogue, a reviewer or the entity, is never replaced, and a second run adds nothing.

### Directory

24 entities to a page (spec 17 section 5), and largest Awarded first by default. The default is never written to the address; `?sort=name` and `?sort=proposals` choose the others.

## Out of scope

- Ekklesia proposals with no proposer name (28 rows in the 2025 cycle) stay untied.
- DigiFT and HoudiniSwap, whose sites block automated checks and which INDEX:80 does not list, are left for a person to verify. They are not created.
- Descriptions for the new entities: they need a person to write them.

## Test cases

- Seeder: a v2 import over a database that already has an entity adds that entity's missing ties, leaves its details untouched, creates new entities, and a second run of the same version is a no-op. A different checksum for a used version still throws.
- Catalogue: the v2 file validates, keeps every v1 entity with the same id, slug and kind, has unique ids and slugs, and every proposal tie uses the `intersect` source.
- Profile: a tie to an Ekklesia-only proposal resolves to its title, cycle and status. A tie that matches neither a stored nor a synced row still returns 503.
- Attribution: `readProposalEntity` finds a tie stored under either source form.
- Logo backfill: an entity without a logo gains the catalogue logo and one history entry; an entity with its own logo keeps it with no new entry; a repeat run adds nothing.
