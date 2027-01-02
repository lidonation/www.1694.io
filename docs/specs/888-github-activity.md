# A year of GitHub activity for entities' code (#888)

A daily queue job reads the public repositories of the organisations and repositories in [`entity_work_items`](../implementation/886-entity-work-records.md). The Body of work tab reads what it saved, so a page never waits for GitHub. The [Work done tab](980-work-done-tab.md) also shows the issues, pull requests and releases that the same job reads for funded code.

## Requirements

- **R1** A daily queue job reads every stored organisation and repository, through the shared HTTP client. It is on the queue dashboard and in the list of recurring jobs.
- **R2** For each repository it saves the name, address, description, language, date of the last commit, commits in each of the last 52 weeks, and the weeks in which a version was tagged.
- **R3** Only commits on the default branch count, and the saved data names that branch.
- **R4** Forks and repositories marked as left out are not read.
- **R5** A renamed repository keeps its history and links to its new address.
- **R6** Each repository is saved on its own. One that is missing, private or empty does not stop the others or change their data. A failed read keeps the last copy, and an older run never replaces a newer one.
- **R7** Names and email addresses of commit authors are neither requested nor saved. Since [#955](955-repository-reach.md) the job asks for the ID of their GitHub account, only to count different people. The IDs are not saved.
- **R8** Preview and production pass `GITHUB_PUBLIC_READ_TOKEN` to the queue, and to nothing else. When it is missing or refused, the job says so and stops. The token is never in a log or in saved data.
- **R9** At GitHub's request limit the job stops cleanly, and the next run goes on.

## Tables

- **`github_repositories`**: one row for each repository, under GitHub's own ID.

  | Column | Meaning |
  | --- | --- |
  | `name`, `url` | The current address |
  | `checked_at` | When GitHub last answered whether the repository is there |
  | `missing_since` | When it was first found deleted or private. The figures from before stay. Null while it is there |
  | `read_at` | When the figures below were read. Null until the first reading: that is "not read yet", not "no activity" |
  | `default_branch` | The only branch whose commits count. Null for an empty repository |
  | `last_commit_at` | The last commit on that branch, also when it is older than a year |
  | `first_week` | The Monday on which the first of the 52 weeks starts |
  | `contributors`, `forks` | People who committed in the 52 weeks, and GitHub's count of copies ([#955](955-repository-reach.md#contributors-and-forks)). Null when the last reading was before that change |
  | `weekly_commits`, `weekly_versions` | 52 numbers each, from `first_week` on. A version was tagged in a week when its number is above 0 |

- **`entity_work_repositories`**: which repositories each work item brings. A repository can have several rows, for several entities or because an entity lists both it and its organisation, so count it once. Whether it is shared is in `entity_work_items` ([shared work](../implementation/886-entity-work-records.md#shared-work)).

## Rules

- **Weeks** start on Monday, 00:00 UTC. The last one is the week the reading was made in, so it is not over yet. A repository that was not read for a while has older weeks: use its own `first_week`.
- **A commit** counts in the week of its commit date. The job reads the dates and counts them itself. GitHub's own count between two dates left out 4 of 607 commits of `MeshJS/mesh` on 29 December 2026, because they were not in date order.
- **A version** is a tag with a version number in it, such as `v2`, `1.4.0` or `core@1.9.0`. Tags such as `nightly` do not count. Its date is the tag's own, or the commit's when the tag has none.
- **A fork** is left out even when the catalogue lists it by name, because its branch holds other people's commits.
- **A repository that leaves its organisation** stays with the entity under its new address. To remove it, leave it out. That also removes a repository that was deleted or made private, by the last name it had.
- **An organisation that changes its name** is no longer found. The job goes on reading the repositories it knows, and warns every day until the catalogue has the new name.

## A run

1. List the repositories of each organisation and look up single ones by name. Save which entity holds what.
2. Look up by ID what was not found that way: it was renamed, moved or deleted.
3. Read the issues, pull requests and releases of repositories linked by name to an enacted treasury withdrawal, for the [Work done tab](980-work-done-tab.md). The Cardano gateway says which are enacted. When it cannot answer, this step keeps its last copy and the next one still runs.
4. Read the activity of each repository, starting with the one read longest ago. One that was read in the last 20 hours is skipped, so a retry or a deployment reads only what is new or failed.

A repository or organisation that cannot be read or saved does not stop the others. All of them are named in one error in the log at the end, and the job fails so that the queue tries again and alerts. One that is gone is not a failure. When the run ends at GitHub's limit, the warning about the limit names them instead.

On 29 December 2026, 216 repositories took 484 requests and 4.5 minutes. The limit is 5,000 requests an hour.

## The token

`GITHUB_PUBLIC_READ_TOKEN` is a protected CI/CD variable for Preview and production: a fine-grained token that can only read public repositories. [`ci/add-github-read-token.sh`](../../ci/add-github-read-token.sh) adds it to the queue's Secret at each deploy. **It expires on 2 January 2028.** @profd2004 renews it.

To replace it, change the variable, deploy, and restart the queue-backend pods, which read the Secret only when they start. Then retry the failed job on the queue dashboard.

## Test cases

| Requirement | Test |
| --- | --- |
| R1 | `queues.module.spec.ts`, `ci/tests/backend-timers.test.py`, `github-activity.spec.ts` |
| R2–R7, R9 | `queue-backend/src/github-activity/github-activity.spec.ts` |
| R8 | `ci/tests/add-github-read-token.test.sh`, `github-activity.spec.ts` |
