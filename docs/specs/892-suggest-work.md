# Suggest missing work or report a wrong link (#892)

People who manage an entity can tell us, from its [Body of work tab](891-body-of-work-tab.md), that a repository or app is missing, or that a link between work and an award is wrong. A reviewer at Lido Nation decides. Nothing changes on the page before that.

This extends the [tie requests](../entity-claims-api.md#governance-action-tie-requests-617): the same table, the same routes, the same **Ties** queue and the same limit of five requests a minute.

## Requirements

- **R1** The tab has a **Suggest work** button for people who manage the entity, and for nobody else. The API refuses everyone else: 401 signed out, 404 for a person who does not manage the entity.
- **R2** The form asks for a repository or app, the award it belongs to if there is one, and a public link that proves it.
- **R3** The same form reports a wrong link between work and an award.
- **R4** An address that is not a GitHub repository, and a repository that does not exist, are refused with a clear message.
- **R5** Sending the same request twice makes one request.
- **R6** Nothing is public before a decision, and declining adds nothing public.
- **R7** Approving a suggestion stores the work and a confirmed link with the reviewer and the date, and adds a Record entry.
- **R8** Approving a report removes the link, adds a Record entry, and a later catalogue import does not bring the link back.
- **R9** Reviewers decide in the Ties queue, and the manager is told either way.
- **R10** The form works by keyboard and gives focus back to the button when it closes.
- **R11** All six languages. The review screen stays in English, as before.

## Choices

- **A repository** is looked up at its public github.com address, without a token: the GitHub token stays with the queue. A renamed repository is stored under its new address. A private repository counts as not existing. When GitHub gives no clear answer, the request is not saved and the form asks to try again.
- **An app** has to be on the cardano.org leaderboard, because the tab has nothing to show for another one. It is found by its name or label there.
- **An award** is one that the entity holds, chosen from the tab. When its source cannot be read, the request is not saved.
- **A report** is about a link to an award. A repository or app that is not the entity's at all still goes through the dispute form, and approving a report keeps the work listed.
- **A link to a whole organisation** is reported as one, because it shows on each of its repositories.
- **One award can have two names**, the withdrawal and the budget proposal that asked for it. Approving a report removes both.
- **Work that another entity holds too** is marked shared on both when it is approved, as the [work records](../implementation/886-entity-work-records.md#shared-work) require. The reviewer sees who else holds it.
- **The reviewer** is stored as their stake address, which the public API never returns.
- **A funding group's** awards are on its group page, so its managers can suggest work without an award only.

## API

`POST /entities/:slug/tie-requests` also takes these two bodies:

```json
{
  "kind": "suggest_work",
  "work": { "kind": "github_repository", "address": "https://github.com/owner/name" },
  "award": { "source": "intersect-grants", "id": "the-award-id" },
  "evidenceUrl": "https://example.com/report"
}
```

```json
{
  "kind": "report_link",
  "work": { "kind": "github_repository", "ref": "owner/name" },
  "award": { "source": "intersect-grants", "id": "the-award-id" },
  "evidenceUrl": "https://example.com/report"
}
```

An app is `{ "kind": "leaderboard_app", "name": "…" }`. `award` is optional in a suggestion. Its `source` and `id` are those of `GET /entities/:slug/body-of-work`.

| Status | When |
| --- | --- |
| 201 | `{ id, kind, submittedAt }` |
| 404 | The account does not manage the entity |
| 409 | It is on record already, it is waiting already, or the award or the link is no longer on record |
| 422 | It is not a GitHub repository, there is no such public repository, or the app is not on the leaderboard |
| 429 | More than five requests in a minute |
| 503 | GitHub or the source of the award could not be read |

`GET /entity-review/ties` returns these requests among the others, each with its `kind`. `GET /entities/:slug/tie-requests` still lists requests about governance actions only.

## Test cases

| Requirement | Test |
| --- | --- |
| R1 | `EntityBodyOfWork.test.tsx`, `backend/test/entity-review.e2e-spec.ts` |
| R2, R3, R10 | `EntityWorkRequest.test.tsx`, `cypress/e2e/Entities/bodyOfWork.cy.ts` |
| R4 | `backend/src/entity-review/github-repository.spec.ts`, `frontend/src/tests/lib/githubRepository.test.ts` |
| R4–R8 | `backend/src/entity-review/work-requests.sql.spec.ts` |
| R7, R8 (Record tab) | `EntityRecord.test.tsx` |
| R9 | `TiesQueue.test.tsx`, `reviewCopy.test.ts`, `entity-review.e2e-spec.ts`, `queue-backend/src/mail/entity-message-copy.spec.ts` |
| R11 | `src/tests/i18n` |
