# The kind of work of each project and open request (#941)

Each tracked treasury project and each open request for treasury money has one main kind of work, and a person confirms it before anybody sees it. [Spec 939](939-compare-projects.md#kinds-of-work) has the list of kinds and how to choose one. The comparison (#942, #947), the list of projects (#950) and the open request (#948) use it.

**Waiting for Lido Nation:** the points in [Open points](#open-points).

## Requirements

- **R1** A project or request has at most one public kind: the newest one a person confirmed. `other` is allowed.
- **R2** A kind has its reviewer and the day of the review. Without both it is a suggestion, and no public answer has it.
- **R3** The first kinds come from a dated file that a migration loads. Loading the file again changes nothing. An edited file is refused: a correction goes in a new dated file.
- **R4** Nothing is edited or deleted. A change adds a row, and the earlier ones are the history.
- **R5** Every project that 1694.io tracks and every open request has a confirmed kind, or waits in the review queue. The test projects `EX-000-01`, `EX-000-02` and `12345` have none.
- **R6** A reviewer confirms or changes a kind at `/review/kinds`. What nobody has confirmed comes first, oldest first, and is counted with the other queues.
- **R7** Two reviewers cannot overwrite each other.
- **R8** The site's API gives the confirmed kind of a governance action, a proposal and a tracked project.
- **R9** The CMS shows the table and its history, read-only.
- **R10** Any reviewer on the existing list reviews a new request, within 3 working days after it appears.

## The table

`treasury_kinds_of_work`, created and filled by migration `1798855200000`. It is append-only.

| Column | What it holds |
| --- | --- |
| `network` | `mainnet`, where the tracked contracts are |
| `subject` | `project`, `action` (a treasury withdrawal) or `proposal` (a budget proposal) |
| `instance_id` | The contract that holds the project. Null for a request |
| `ref` | The project ID, the action as `<tx hash>#<index>`, or the proposal's ID as on its own page |
| `kind` | One of the nine kinds |
| `note` | Why. Never public |
| `file` | The dated file the row came from. Null for a decision made on the site |
| `reviewer`, `reviewed_on` | Who confirmed it and when. Both null for a suggestion |

A project without an ID has its funding output (`<tx hash>#<index>`) as `ref`. The chain sets it and it never changes.

## The first file

`backend/src/kinds-of-work/data/kinds-of-work-2027-01-01.json` has 69 entries:

- the 67 projects matched to an action, confirmed on 1 January 2027;
- the 68th project, Blink Labs' Dingo, as a suggestion (`core-protocol`). Its contract `d161c89f…` is matched as a whole, so no public answer has the project, and it has no project ID. It was not in the list that was confirmed, so it waits in the queue;
- the only open request on that day, the maintenance of Mithril, confirmed.

The only budget poll cycles open that day were for grants, which are left out (see below).

## What is in the queue

| Subject | Which ones | Named by |
| --- | --- | --- |
| Projects | Every row of `treasury_project` that is not a test | `project:<contract>:<ref>` |
| Actions | Treasury withdrawals that are open for voting or ratified, and any that already has a kind | `action:<tx hash>#<index>` |
| Proposals | Proposals of a DRep poll whose cycle is open or ongoing, without a governance action and not withdrawn | `proposal:<ID>` |

- Grants are left out: a group pays them, not the treasury.
- An enacted request becomes a project with a kind of its own. Nothing is copied from the request.
- Off Mainnet the queue is empty.
- The count is `null` when the gateway does not answer within 3 seconds. The other queues work as usual.
- There is no alert for a request that waits longer than 3 working days. The list shows when each action was submitted. A budget proposal has no such date, so it reads "No date" and comes after the dated items that wait.

## Review API

Under the reviewer guard, with `Cache-Control: no-store`. Anyone off the list gets a 404.

| Route | Answer |
| --- | --- |
| `GET /entity-review/kinds?page=&pageSize=` | One page of the queue |
| `GET /entity-review/kinds/:id` | The item, its text, its actions, its kind or suggestion, its history and its `revision` |
| `POST /entity-review/kinds/:id/decision` | Takes `kind`, `note` and `revision`. Gives the kind, the history and the new `revision` |

`revision` is the ID of the confirmed row that the reviewer read, or null. A decision with an old one is refused with a 409.

## Site API

`kindOfWork` is a kind or null. Null means that nobody has confirmed one.

| Route | Where |
| --- | --- |
| `GET /governance-actions/:id` | `treasury.kindOfWork` for the request, and `treasury.distribution.contracts[].kindOfWork` for each project |
| Proposal records | `kindOfWork` for the proposal, and `distribution.contracts[].kindOfWork` for each project. A kind confirmed under the proposal's Intersect or Ekklesia ID still counts once the proposal is linked to its action |

The lists and comparisons of treasury projects have it too, on the site and on `/v1` ([#942](942-project-comparisons.md)). The reviewer and the note are not in any public answer.

## Why changes are made on the site and not in the CMS

The ticket asks for later changes in the CMS. The CMS reads the app database with a login that cannot write ([CMS app models](cms-app-models.md)). Letting it write would skip the list of reviewers, the history and the check in R7. So changes are made at `/review/kinds`, like treasury matches ([spec 878](878-treasury-match-review.md)), and the CMS shows the result.

## Test cases

| ID | Requirement | Case | Test |
| --- | --- | --- | --- |
| T1 | R1, R4 | The newest confirmed kind is given. An update or a delete is refused | `kinds-of-work.sql.spec.ts` |
| T2 | R2 | A suggestion is never given, even when it is newer than a confirmed kind | `kinds-of-work.sql.spec.ts` |
| T3 | R3 | The second load adds no row. An edited file is refused | `kinds-of-work.sql.spec.ts` |
| T4 | R5 | The file has every matched project, the one without an ID and the open request | `kinds-of-work.sql.spec.ts` |
| T5 | R5, R6 | With the recorded ledger, the queue has all 68 projects and no test project, and the unconfirmed ones come first | `kind-review.http.spec.ts` |
| T6 | R6 | An account off the list gets a 404. The count is null when the gateway is down | `kind-review.http.spec.ts` |
| T7 | R7 | An old `revision` is refused, and only one of two decisions made at once is saved | `kind-review.http.spec.ts` |
| T8 | R6 | A proposal is listed only while its cycle is open | `kind-review.http.spec.ts` |
| T9 | R8 | The action, the proposal and the project give the confirmed kind and never a suggestion | `governance-action-record.service.spec.ts`, `proposal-record.sql.spec.ts`, `treasury-contracts.sql.spec.ts` |
| T10 | R9 | The CMS schema has the table | `cms-app-models.sql.spec.ts` |
| T11 | R6, R7 | The screen confirms a suggestion, asks for a kind and a reason, and keeps what was typed after a refusal | `KindsQueue.test.tsx` |
| T13 | R1, R8 | A proposal keeps its confirmed kind after it is linked to its action | `proposal-record.sql.spec.ts` |
| T12 | R1 | A second person agrees on at least 13 of 15 projects drawn at random | By hand: [the sample](../implementation/941-kinds-of-work-sample.md) |

## Open points

1. **Name the reviewer of new requests** before the DRep launch. Until then it is anyone on the reviewers' list.
2. **Confirm the kind of Dingo** at `/review/kinds`.
3. **The second reading of 15 projects** (T12).
