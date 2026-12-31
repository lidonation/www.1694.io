# A saved copy of Project Catalyst awards (#914)

A daily queue job saves the Project Catalyst proposals linked to entities. The API reads that copy, so an outage of [Catalyst Explorer](https://www.catalystexplorer.com) no longer hides them. On 30 and 31 December 2026 it answered 503, and the figures of every entity with Catalyst proposals were missing.

## Requirements

- **R1** A daily queue job reads the proposals of every linked entity, and once after each deployment. It is on the queue dashboard and in the list of recurring jobs.
- **R2** For each proposal it saves the ID, fund, campaign, title, both statuses, the requested and received amounts, currency, link and the time it was read. A missing amount stays missing, never 0.
- **R3** A proposal is saved once, however many entities it is linked to, and is given for each of them. Its amount is never added across entities.
- **R4** A failed, slow or short reply changes nothing for that entity and fails the run. The other entities are still saved.
- **R5** The API reads only the saved copy, and gives the date it was read.
- **R6** An entity that was never read is `unavailable`, not empty.

## What is short

A reply is refused when it has:

- fewer proposals than its own `total`;
- none of the proposals that are linked by ID;
- no proposals at all, also when the entity has only groups;
- an amount that is neither a number nor missing;
- not every proposal we have already saved for the entity.

So nothing disappears because Catalyst Explorer left it out. Only our own list can take a proposal away from an entity: remove its link in [`packages/catalyst`](../../packages/catalyst/README.md), and the next good reading drops it. The proposal itself stays in `catalyst_proposals`.

A linked ID that Catalyst Explorer has never given is logged as a warning, and the rest is saved.

### When a proposal is really gone

If Catalyst Explorer removes a proposal for good, or a group gives one up, the job fails every day and names the entity and the proposal. The entity keeps its last copy and date meanwhile. Check the proposal on Catalyst Explorer. If it is linked by its ID, remove the ID from `packages/catalyst`. If it came from a group, delete its row in `catalyst_entity_proposals`.

## Tables

- **`catalyst_proposals`**: one row for each proposal, with the values as Catalyst Explorer gives them.
- **`catalyst_entity_reads`**: when all proposals of an entity were last read together. No row means never.
- **`catalyst_entity_proposals`**: which proposals an entity has, and the group each was found in.

An entity is saved in one transaction, and never with an older reading than the one saved.

## In the API

| Where | Date |
| --- | --- |
| `GET /entities/:slug/catalyst-proposals` | `readAt`. The profile shows it under the proposals. 503 while nothing is saved |
| `GET /entities/:slug/awards` and `/body-of-work` | `readAt` of the `project-catalyst` source |
| `GET /entities` | `catalystReadAt`, the oldest date among the rows of the page. The [table](911-entity-directory-views.md) shows it above the rows |

## Test cases

| Requirement | Test |
| --- | --- |
| R1 | `queues.module.spec.ts`, `ci/tests/backend-timers.test.py`, `catalyst.spec.ts` |
| R2–R4 | `queue-backend/src/catalyst/catalyst.spec.ts`: a good run, a 503, a time-out, an empty and a short reply |
| R3, R5, R6 | `backend/src/entity-registry/catalyst-proposals.service.spec.ts` |
| R5 | `entities.sql.spec.ts`, `CatalystProposalsPanel.test.tsx`, `EntityTable.test.tsx` |
