# Entities, funding, the treasury and surveys on `/v1` (#904)

What 1694.io adds to the chain: who the funded organisations are, what they were awarded, and how budget
proposals and surveys turned out. The shared rules are in [#901](901-public-api-contract.md) and the pods in
[#900](900-public-api-pods.md).

## Routes

| Route | Gives | Read by |
| --- | --- | --- |
| `GET /v1/entities` | Entities by name, with logo and page | `PublicEntities` |
| `GET /v1/entities/{slug}` | One entity, its awards and proposals | `StrictEntityAwards`, `EntityProposalsReader`, `BudgetProposals` |
| `GET /v1/funding-groups` | Groups and their cycles | `funding-groups.controller.ts` |
| `GET /v1/funding-groups/{group}` | One group, with the steps, dates and actions of each cycle | The same |
| `GET /v1/budget-proposals` | The proposals, awards and grants of one cycle | `CycleProposalsService` |
| `GET /v1/budget-proposals/{id}` | One of them, with its text and poll result | The same, `EkklesiaResultsReader` |
| `GET /v1/treasury` | Treasury, reserves, fees and deposits at the start of each epoch | The gateway's `treasury` route |
| `GET /v1/treasury/before-governance` | The payments before governance, in two groups ([#922](922-treasury-before-governance.md#the-public-api-and-the-agent-tool)) | `EarlyTreasuryPaymentsService` |
| `GET /v1/treasury/projects` | Every project paid from a tracked treasury contract ([#942](942-project-comparisons.md)) | `TrackedProjectsService`, `StrictProjectApprovals` |
| `GET /v1/treasury/projects/compare` | Up to four of them with milestones, history and the votes that approved them | The same |
| `GET /v1/surveys` | Valid CIP-179 surveys | `GatewaySurveys` |
| `GET /v1/surveys/{id}` | One survey, with its result once that is final | The same |

## Requirements

- **R1.** One entity gives its awards and proposals. Awards in several units stay apart.
- **R2.** Each amount has its unit, and each figure its source and the day it was read.
- **R3.** Nothing holds a wallet, email address, claim, dispute, review, comment, reaction or note.
- **R4.** The database role cannot read those either, nor the evidence that reviewers write down.
- **R5.** A merged entity, or an earlier slug, leads to the entity that replaced it.
- **R6.** A survey gives no result, not even a running total, before its result is final.
- **R7.** A published logo is a full link, next to the link to the entity's page. Without one it is null.
- **R8.** A source that cannot be read is a `503`. A list is never cut short.

## Amounts

An amount that can be in more than one unit is `{ amount, unit }`, with `amount` as an exact decimal string. A
figure also has `source: { name, url, readAt }`. Nothing is converted. Totals are per program, meaning
(withdrawn, awarded, paid) and unit.

## What is left out, and why

- **Project Catalyst awards.** When `/v1` was built they were read live from Catalyst Explorer, which these pods
  cannot reach. There is a [saved copy](914-saved-catalyst-awards.md) since #914, which `/v1` does not use yet.
  `notIncluded` names the program and links to the awards there, so nobody takes the list for complete.
- **What a treasury contract paid on, in an award.** `paid` is null for a treasury withdrawal, and an award says
  what was withdrawn. `/v1/treasury/projects` has what each project was paid (#942).
- **The text of a survey that keeps it off chain**, such as those of the Voting Center. The pods cannot fetch it.
  `document` gives its address and hash.
- **Running totals of open surveys**, and weights by stake. Every answer counts once.
- **The search by wallet** that the site's proposal list has: it would tell whom a wallet belongs to.
- Dollar amounts members asked a DAO for, and the figures groups report about themselves.

All of these can be added later without breaking anyone.

## One proposal, one answer

A proposal says the same under its entity as in the list of its cycle. `EntityProposalsReader` only tells which
proposals are tied to an entity. `BudgetProposals` reads each of them from its cycle, because the stored row has
no poll and not the name and amount that the proposer sent.

## Emails and wallets in texts

Authors write contacts in titles, summaries and descriptions. A route with `hidesContacts` replaces each email and
payment address in its answer with a note. All routes here except the treasury have it. `/v1/governance-actions`
keeps payment addresses, as #901 decided.

## Database access

`READABLE_COLUMNS` in `database-access.ts` lists tables that also hold something private. The role can read the
named columns only, so a reader must never use `SELECT *` on them. A budget proposal that went back to draft is
stored without its content, so the role cannot read that either.

## Test cases

| Requirement | Test |
| --- | --- |
| R1 to R8 | `backend/src/public-api/entity-data.sql.spec.ts`: every migration, the real registry and the role itself |
| R3 | `contacts.spec.ts`, `openapi.spec.ts` |
| R4 | `database-access.sql.spec.ts` |
| Every definition has a route | `public-api.module.spec.ts` |
