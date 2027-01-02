# Who builds a repository and who uses it (#955)

The Body of work tab shows three more figures for each repository: contributors, forks and the projects that use its packages. The first two come with the [GitHub activity](888-github-activity.md). "Used by" has its own source and its own queue job, described here.

## Requirements

- **R1** Contributors: how many different GitHub accounts wrote a commit on the default branch in the 52 weeks. One person counts once, and bots do not count.
- **R2** Only the number is saved. Names, email addresses and account IDs are not.
- **R3** Forks: GitHub's own count of the copies others made.
- **R4** Contributors and forks add no GitHub requests.
- **R5** "Used by" is read in its own recurring job in `/queue-backend`.
- **R6** Only packages that the project publishes itself count. A project that uses several of them counts once.
- **R7** The entity's own repositories are left out.
- **R8** The page shows the date of the source's figures, credits it, and says when a count is not complete.
- **R9** "No package found", "not read yet" and zero are three different answers.
- **R10** A failed or limited reading keeps the last copy and leaves the commit figures alone.
- **R11** A repository read before this change has null for the new figures. The page says "not read yet", but not for one that is gone from GitHub, because it is not read again.
- **R12** One line under the activity strip shows the figures. Its button opens the list of projects, also by keyboard, and nothing scrolls sideways at 390 px or 1440 px.
- **R13** "Used by" is in Where this comes from, and all text is in six languages.

## Contributors and forks

The job asks for the GitHub account of each commit's author in the requests it already makes, counts the different ones in memory and saves the number in `github_repositories.contributors`. `forks` is GitHub's `forkCount`.

A commit whose email address belongs to no GitHub account cannot be counted, and the page says so. GitHub names bots as such. `renovate-bot` is an ordinary account, so it is left out by its ID. Other scripts that use an ordinary account count as a person.

## The source of "Used by"

GitHub has no API for the "Used by" on its website, and we do not scrape it. We read [ecosyste.ms](https://ecosyste.ms), checked on 1 January 2027:

- **Licence.** The data is under CC BY-SA 4.0, so the page credits ecosyste.ms. Its [terms](https://ecosyste.ms/terms) also limit the platform to personal use and exclude commercial use and automated data gathering. Darlington decided on 1 January 2027 to use it. Other licences are [on request](https://ecosyste.ms/commercial).
- **Limits.** The [free tier](https://ecosyste.ms/pricing) is 300 requests an hour. The API's own headers said 5,000, so we keep to the lower number.
- **Languages.** npm, crates.io, PyPI, Maven Central, Go and Hackage are covered. **CHaP, where most Cardano Haskell packages are, and Aiken packages are not.** `IntersectMBO/plutus` and `aiken-lang/stdlib` have no package there. That is why the page says "no package found" and not "publishes no package".

## Which packages are the project's own

Anyone can publish a package that names someone else's repository. `MeshJS/mesh` has personal copies from two other people. In each registry, a package counts when one of these holds:

1. **Its publisher is the repository's owner**: the npm scope, a maintainer's login or a part of the Maven group is the owner's GitHub name. Case, `-`, `_` and `.` are ignored.
2. **Its name is that of the repository or its owner**, without a scope. This counts only when rule 1 finds nothing in that registry. `cardano-serialization-lib` on npm is a copy by someone else, while `@emurgo/…` is the real one.
3. **It shares a maintainer** with a package found by rule 1 or 2. That is how all of `pallas-*` is found.
4. **It is in an npm scope that one of those packages is in**, and its record at ecosyste.ms names the repository. Only the owner of a scope can publish in it. `@meshsdk/core` no longer names its repository and is found this way.

A Go module is any repository that someone once asked the Go proxy for, so it counts only when GitHub calls the repository Go and the module has its address. Copies that Linux distributions, Homebrew, Nix and WebJars make are left out, as are packages removed from their registry. A deprecated package still counts, because others still use it.

The rules are strict, so some packages are missed. A project that publishes under a name unrelated to its GitHub name shows "no package found". Rule 2 can be wrong when a stranger takes a project's name in a registry that the project does not use.

## What counts as a project

A public repository that names one of the packages in a manifest, such as `package.json` or `Cargo.toml`. One that has it only through another package, in a lock file, does not count. Forks do not count either.

For each package the job reads up to 500 repositories, those with the most stars first, and up to 60 requests for each repository of ours. When there are more, or more than 500 packages name the repository or are in one scope, `complete` is false and the page says "at least".

The entity's own repositories are left out when the page is read, because one repository can belong to several entities. Left out are all repositories of the same GitHub owner, of the entity's organisations, and those it holds one by one.

## Tables

- **`repository_usage`**: one row for each repository, with `tried_at`, `read_at`, `packages`, `figures_from` and `complete`.
- **`repository_dependents`**: the repositories that use it, each once, with name, address and stars.

## A run

The `repository-usage` job runs every hour, at :50, and stops after 250 requests. It has no run at deployment, because two runs in an hour could pass the limit.

1. Take the repositories whose GitHub activity was read, and whose usage was not read for seven days. The one tried longest ago comes first.
2. Ask for the packages of 50 repositories in one request. Most have none, and that is saved at once. The source cuts its answer off at 1,000 packages without saying so, so a full answer is asked for again in halves.
3. For the others, read the packages in full, choose the project's own, and read who uses them.

Each repository is saved on its own, in one transaction. One that fails is tried again after 20 hours and is named in the error. Three failures with no library read in between end the run, because then the source is down. A repository without a package does not count as read here: nothing was asked for it. At the source's limit the run ends without an error, and the next one goes on. A run that is refused before it read anything fails, because ecosyste.ms answers 429 to a blocked client too. It blocks the default names of HTTP clients, so the job sends `package-usage-reader`. They ask for a contact address in that name; it is not sent.

On 1 January 2027 production had 3,026 repositories: about 61 requests for step 2, and up to 60 for each library.

## Test cases

| Requirement | Test |
| --- | --- |
| R1–R4, R11 | `queue-backend/src/github-activity/github-activity.spec.ts` |
| R5 | `queues.module.spec.ts`, `ci/tests/backend-timers.test.py` |
| R5, R6, R8–R10 | `queue-backend/src/repository-usage/repository-usage.spec.ts` |
| R7–R9, R11 | `backend/src/entity-registry/entity-body-of-work.sql.spec.ts` |
| R8, R9, R12, R13 | `EntityBodyOfWork.test.tsx` |
| R12 | `cypress/e2e/Entities/bodyOfWork.cy.ts` |
| R13 | `src/tests/i18n` |
