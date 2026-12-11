# Entity public-record registry (#496)

## Locked contract and scope

Target: `release/2.0.0`. Source: issue #496 and spec17 sections 3, 4, 6.2,
15.2 and 18; spec09 logo decisions; #369 curated-data implementation.

- R1: Stable `ent_…` identity, seven kinds, immutable canonical slug, shared slug
  namespace with reserved redirects; renaming changes a detail, not identity.
- R2: One current row per entity/detail (name, description, logo, website, X,
  GitHub, Cardano Forum), each with source, evidence and finite calendar date.
- R3: Network-qualified governance-action and off-chain-proposal ties, each with
  basis, evidence and finite calendar date enforced in PostgreSQL.
- R4: Entity/group and entity/DRep pairs, with reverse lookup indexes.
- R5: Record entries hold date, change and exactly `The entity`, `Lido Nation`,
  or `Public record`; append-only even through raw SQL/repository access.
- R6: Checked, versioned initial public-record catalogue, four permitted logos,
  transactionally imported once; re-import never overwrites later human edits.
- R7: One reversible migration loads the frozen initial catalogue, independent
  of evolving seed validation/repository code; existing indexed data unchanged.
- R8: Status derived from approved-claim and live-wallet-link facts, not freely
  assigned. Claims, proofs and public APIs remain their own tickets.

Database tables: `entities`, `entity_slugs`, `entity_details`,
`entity_governance_actions`, `entity_proposals`, `entity_groups`, `entity_dreps`,
`entity_records`, `entity_imports`.

`entities` holds `approved_claim_count` and `active_wallet_link_count` (zero at
creation) and a generated `status`: `unclaimed`, `claimed`, `claimed_wallet_linked`.
Future claim/link writers must maintain these projections from authoritative rows
in the same transaction, including withdrawal/revocation. Old proofs still count
while live. These counters are not an authentication/permission source; this ticket
exposes no API to write them. Claim/proof tables and their workflows are not built.

Governance actions use network + transaction hash/index reference (`hash#index`),
like funding_cycle_actions, rather than a foreign key into a partially synced chain
cache. Off-chain proposals use network + upstream source + opaque id (the existing
proposal record is relayed, not a local entity). DRep references use network +
canonical id; no DRep ownership or real-world identity is inferred from research.
Group pairs reference the existing funding_groups slug. None of these ties proves
wallet control, endorsement or submission; their basis/evidence explains the tie.
The existing Proposal.returnStakeAddress is neither copied nor changed.

## Guidance discovery

Read root AGENTS.md, CLAUDE.md, README.md, CONTRIBUTING.md, backend README,
package scripts/configuration, CI, docs/dependency-upgrades-2.0.md and relevant
specs/patterns. This fresh checkout and its bounded workspace/parent search have
no .spec or .claude/docs constitution/spec directory. The checked-in docs/specs
and explicit ticket are the current applicable specification. No hidden or
ignored project guidance was present before dependency installation.

## Initial data decisions

The frozen `public-record-2026-11-19.json` uses four canonical identities from
spec17, with spec09's Amaru (not PRAGMA) identity and canonical group slugs.
It contains 84 mainnet entity/action ties: Intersect 78, Amaru 3, Cardano Builder
DAO 2 (including its unratified further request), AlphaGrowth 1. Ties are not
exclusive: the same action can name an administrator and a recipient, with no
claim that either controls its return address. Research is historical, not a
fresh chain read. Dates of observations stay 19 November; later canonical
identity/description/permission details cite the 2 December catalogue/spec.
No off-chain proposal id or DRep identity was established in this source: those
tables are ready but start empty. A project/vendor contract label is not silently
promoted to a real-world entity or assigned a guessed kind. No sample identities
from the design boards are imported. Only the four permitted official logos are
referenced, unaltered, from the existing frontend assets. Missing socials remain
absent, not invented empty-string values. Amaru's website cites the catalogue's
published treasury page, not PRAGMA's website.

## Import and write operations

The migration runs through the existing startup migration glob and transaction
mode `each`. Its input and normalized checksum are pinned by retained tests. Do
not edit this initial migration or JSON after release. The schema, load, Record
entries and import receipt all commit together. `down()` removes only this
registry's objects; roll application readers back before reverting the migration.
It never touches the chain cache or funding catalogue.

Validate without database access, from `backend/`:

```sh
pnpm exec ts-node scripts/seed-entities.ts --check
pnpm exec ts-node scripts/seed-entities.ts --check path/to/reviewed-catalogue.json
```

An authorized operator with the intended DATABASE_* configuration can bootstrap
additional identities after migration:

```sh
pnpm exec ts-node scripts/seed-entities.ts path/to/reviewed-catalogue.json
```

The full file is validated before connecting/writing. Imports use a dedicated
transaction advisory lock across processes, a version/checksum receipt, and one
transaction for all entities and their ties/Records. A repeated version with the
same content is a no-op; changed content under an existing version is rejected.
A new version may add identities, but existing identities are skipped (id/slug/kind
conflicts rejected). It is deliberately **not an editorial upsert**: research must
not overwrite a claimant's later name, sourced details or reviewed ties. Editorial
changes use the later reviewed workflows and append a Record in their transaction.
Each new entity gets exactly one `Built from the public record` entry. Omitted
identities and details are retained, never deleted by an import.

`EntityRecordsRepository` accepts only append and one of the three public actor
labels. Pass the caller's EntityManager/QueryRunner so its change and audit entry
roll back together. PostgreSQL rejects updates, deletes and truncation regardless
of repository. DB administrators who can alter/disable triggers remain trusted
operators; this is not protection against the database owner.

Canonical and redirect slugs share `entity_slugs`' unique namespace. A deferred
composite foreign key requires each canonical slug to point back to its own
entity. IDs, canonical slugs and reserved targets are immutable. An alias row can
reserve a former slug and point straight to an entity; this ticket adds neither a
merge operation nor an HTTP redirect handler. Alias chains are not modelled.

## Verification

The PostgreSQL suite uses `ENTITIES_TEST_DATABASE_URL` (falling back to the
existing CI `QUOTA_TEST_DB_URL`) and a random schema,
cleans it on completion, and checks schema up/down equality including indexes,
sequences and functions. It covers raw loaded values, all kinds, slug collisions,
rename stability, finite provenance, both tie types, network/upstream separation,
append-only enforcement, all status states, concurrent/repeated imports, changed
version checksums, edit preservation, and whole-import/audit rollback. The pure
suite pins inputs and checks invalid data before transaction entry. No API,
frontend route, claim, email, signature proof or merge workflow is exposed.

Shared release deployments remain manual (`app-preview`; `production` after the
normal promotion to main). This MR does not run either. `weblate_screenshots` is
manual/allow-failure on the protected release branch and is unrelated to this
backend-only change. No new environment secret or deployment switch is needed.
