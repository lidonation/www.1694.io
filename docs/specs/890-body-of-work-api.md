# An entity's body of work from the API (#890)

`GET /entities/:slug/body-of-work` returns everything the Body of work tab (#891) shows: an entity's code and apps, the awards behind them, and a year of activity. It joins the [work records](../implementation/886-entity-work-records.md), the [awards](../entity-awards.md), the [GitHub activity](888-github-activity.md) and the [app figures](889-app-leaderboard.md). Nothing is shown yet.

The types are in [`entity-body-of-work.contract.ts`](../../backend/src/entity-registry/entity-body-of-work.contract.ts).

## Requirements

- **R1** One request returns repositories with their linked awards, awards with no work linked, and leaderboard apps with their linked awards.
- **R2** Each link is `suggested` or `confirmed`. Who checked it, and the evidence, are not returned.
- **R3** A repository is listed once, whatever number of awards or work items it has.
- **R4** A shared repository is marked, and its commits are in no figure given for the entity.
- **R5** Each funding source has its totals and the date it was read. GitHub and each leaderboard period have their date too.
- **R6** A source that is missing or out of date is named, and the rest is still returned.
- **R7** A retired address answers `{ slug, redirected: true }`, and an unknown one 404.
- **R8** An entity with nothing on record gets empty groups.
- **R9** An entity that is a funding group gets its groups in `groups`, with their slug and name for the link, and its code and apps. Its awards stay on the group page.
- **R10** A funded repository without commits this year is still returned.
- **R11** Each repository has its contributors, its forks and the projects that use it ([#955](955-repository-reach.md)).

## The awards of a repository

- An award can be linked to one repository or to a whole organisation. A link to an organisation is listed on each of its repositories, with the organisation's name in `organisation`, because nobody said which of them it paid for.
- An award that is linked to a repository both ways is listed once. A confirmed link wins, then the one to the repository itself.
- A link can name the budget proposal that asked for a withdrawal. It is the same award as the withdrawal.
- When the source of a linked award cannot be read, the link stays with `award: null`. Otherwise funded work would look unfunded.
- A link to a treasury action that is not among the awards is in `requests`, apart from `awards`, with the action's ID. It can be open, expired or dropped. The list is empty while the treasury cannot be read. The voting screen uses it ([#956](956-who-is-asking.md)).
- A link to any other request that nobody funded is left out.
- `awardsWithoutWork` holds every award that is on none of the repositories and apps returned. That includes one linked to an organisation that has no repository yet.

## Repositories

- A repository that is on record by itself and with its organisation is listed once, also before the daily job has followed its own record.
- `shared` is true when any record of the repository says so, or when another entity holds it too, also through an organisation.
- `activity: null` means that we have no reading. The daily job has not read it yet, found nothing public under that name, or left it out as a fork. Do not show it as "no commits".
- `activity.contributors` and `activity.forks` are null when the last reading was before #955. Do not show that as zero.
- `usedBy: null` means that we have not read it yet. `packages: 0` means that we found no package of the project. Otherwise `projects` is how many others use it, without the entity's own repositories, and `top` has the 20 with the most stars. With `complete: false` there are more.
- `missingSince` is set when GitHub no longer shows the repository. Its figures are from before that.
- `commits` adds up the entity's own repositories over the 52 weeks from `firstWeek`, the latest year that any of them was read for. Older weeks of a repository that was read earlier are left out.
- Repositories with an award come first, then those with the most commits.

## Out of date

`outOfDate` is true when the last reading is older than this:

| Source | Limit | Why |
| --- | --- | --- |
| GitHub, leaderboard, Project Catalyst | 3 days | They are read daily |
| Used by | 14 days | It is read weekly |
| Cardano treasury | 1 day | It is read live |
| Rounds of the funding groups | 30 days | They are saved copies, as on the profile |

`not read` means that we have nothing from the source yet. `unavailable` means that a funding source could not be read for this answer. `github` and `leaderboard` are null when the entity has no code or no app on record.

A repository that GitHub no longer shows does not make GitHub out of date: the day we last looked for it counts. One that went before its first reading counts as not read.

## Test cases

| Requirement | Test |
| --- | --- |
| R1–R6, R8–R11 | `backend/src/entity-registry/entity-body-of-work.sql.spec.ts` |
| R7 | The same file, and `backend/test/entity-profile.e2e-spec.ts` |
