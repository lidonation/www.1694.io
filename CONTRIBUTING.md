# Contributing to the 1694.io project

Thanks for considering contributing to 1694.io! 😎

The best way to contribute right now is to try things out and provide feedback, but we also accept contributions to the documentation and the obviously to the code itself.

This document contains guidelines to help you get started and how to make sure your contribution gets accepted, making you our newest 1694.io contributor!

## Where to Contribute: Canonical Repository

> **The canonical repository lives on our self-hosted GitLab.**
> Clone, branch, push, and open merge requests here:
>
> ```bash
> git clone ssh://git@git.2lovelaces.io:2222/voltaire/www.1694.io.git
> ```
>
> - **Branches:** `dev` is the integration branch (open MRs against `dev`);
>   `main` is what the production pipeline (`production` job in
>   `.gitlab-ci.yml`) deploys to www.1694.io — it is promoted by maintainers,
>   never committed to directly.
> - **Which branch to start from:** all new `release/2.0.0` work branches from
>   `release/2.0.0` and merges back into it. Fixes for the currently live site
>   target `dev`. `dev` is the Preview site; `main` is mainnet, the production
>   site, so a fix merged into `dev` reaches production only when `dev` is
>   promoted to `main`.
> - **Issues / tickets:** use the
>   [GitLab issues](https://git.2lovelaces.io/voltaire/www.1694.io/-/issues),
>   not GitHub issues.
> - **GitHub** ([lidonation/www.1694.io](https://github.com/lidonation/www.1694.io))
>   is a **read-only mirror** of the `dev` and `main` branches, synced
>   automatically by the `mirror_to_github` CI job. Do not clone it for
>   development and do not open pull requests there — they will not be
>   reviewed or merged. It exists so the public (e.g. the cardano.org apps
>   listing) has a stable, browsable copy of the open-source code.

## Table of Contents

- [Contributing to the 1694.io project](#contributing-to-the-1694io-project)
  - [Table of Contents](#table-of-contents)
  - [Code of Conduct](#code-of-conduct)
  - [Ask for Help](#ask-for-help)
  - [Roles and Responsibilities](#roles-and-responsibilities)
  - [I Want To Contribute](#i-want-to-contribute)
      - [Before Submitting a Bug Report](#before-submitting-a-bug-report)
      - [How Do I Submit a Good Bug Report?](#how-do-i-submit-a-good-bug-report)
      - [Your First Code Contribution](#your-first-code-contribution)
  - [Working Conventions](#working-conventions)
    - [Merge Requests](#merge-requests)
    - [Branch Naming](#branch-naming)
    - [Commit Messages](#commit-messages)
      - [Rationale](#rationale)
    - [Merge Commit MRs and Rebase Branches on top of the Branch You Started From](#merge-commit-mrs-and-rebase-branches-on-top-of-the-branch-you-started-from)
      - [Rationale](#rationale-1)
    - [Versioning](#versioning)
    - [Changelog](#changelog)
    - [Public API](#public-api)
    - [Style Guides](#style-guides)
      - [React](#react)
      - [CSS in Javascript](#css-in-javascript)
      - [CSS / SASS](#css--sass)
      - [Haskell](#haskell)
  - [Development Processes](#development-processes)
    - [Developer workflow](#developer-workflow)
    - [QA Workflow](#qa-workflow)
    - [PO Workflow](#po-workflow)
    - [Tech Lead Workflow](#tech-lead-workflow)

## Code of Conduct

This project and everyone participating in it is governed by the [Code of Conduct](./CODE_OF_CONDUCT.md).
By participating, you are expected to uphold this code.

## Ask for Help

See [`SUPPORT.md`](./SUPPORT.md) should you have any questions or need some help in getting set up.

## Roles and Responsibilities

Roles, decision making and the maintainer nomination process are described in
[GOVERNANCE.md](./GOVERNANCE.md); the people currently holding each role are
listed in [MAINTAINERS.md](./MAINTAINERS.md).

## I Want To Contribute

#### Before Submitting a Bug Report

A good bug report shouldn't leave others needing to chase you up for more information.
Therefore, we ask you to investigate carefully, collect information and describe the issue in detail in your report.
Please complete the following steps in advance to help us fix any potential bug as fast as possible.

- Make sure that you are using the latest version.
- Determine if your bug is really a bug and not an error on your side.
  e.g. using incompatible environment components/versions.
  If you are looking for support, you might want to check [this section](#i-have-a-question).
- To see if other users have experienced (and potentially already solved) the same issue you are having.
- Also make sure to search the internet (including Stack Overflow)
  to see if users outside of the GitHub community have discussed the issue.
- Collect information about the bug:
  - Stack trace (Traceback)
  - OS, Platform and Version (Windows, Linux, macOS, x86, ARM)
  - Version of the interpreter, compiler, SDK, runtime environment, package manager, depending on what seems relevant.
  - Possibly your input and the output
  - Can you reliably reproduce the issue? And can you also reproduce it with older versions?

#### How Do I Submit a Good Bug Report?

We use GitLab issues to track bugs and errors. If you run into an issue with the project:

- Open an [issue](https://git.2lovelaces.io/voltaire/www.1694.io/-/issues/new).
  (Since we can't be sure at this point whether it is a bug or not, we ask you not to talk about a bug yet and not to label the issue.)
- Explain the behavior you would expect and the actual behavior.
- Please provide as much context as possible.
  Describe the *reproduction steps* that someone else can follow to recreate the issue on their own.
  This usually includes your code.
  For good bug reports you should isolate the problem and create a reduced test case.
- Provide the information you collected in the previous section.

Once it's filed:

- The project team will label the issue accordingly.
- A team member will try to reproduce the issue with your provided steps.
  If there are no reproduction steps or no obvious way to reproduce the issue, the team will ask you for those steps.
  The issue would then be marked as `needs-repro`.
  Bugs with the `needs-repro` tag will not be addressed until they are reproduced.
- If the team is able to reproduce the issue, it will be marked `needs-fix`.
  It may possibly be marked with other tags (such as `critical`).
  The issue will then be left to be [implemented by someone](#your-first-code-contribution).

#### Your First Code Contribution

New here? Start with the [README](./README.md) (Getting started / Running
locally) to get the stack running in Docker, then pick a ticket from the
GitLab issue tracker, create a [well-named branch](#branch-naming) from
the branch the work belongs to (`release/2.0.0` for new `release/2.0.0` work,
`dev` for a fix to the currently live site), and open a merge request back
into that same branch (see [Developer workflow](#developer-workflow)).

## Working Conventions

### Merge Requests

Thank you for contributing your changes by opening a merge request!

To get something merged we usually require:
- Follow the merge request template
- Description of the changes - if your commit messages are great, this is less important
- Quality of changes is ensured - through new or updated automated tests
- Change is related to an issue, feature (idea) or bug report - ideally discussed beforehand
- Well-scoped - we prefer multiple MRs, rather than a big one
- Add changes to changelog, see [Changelog](#changelog).

Please reuse the branch naming for the merge request naming.

### Branch Naming

- When creating your branches please create informative names.
- Using prefixes such as `feat/`, `fix/`, `chore/`, `docs/` for branch names are a good start.
- Using the related issue number after the prefix is required.

Examples:
- `feat/123-added-ability-for-dreps-to-change-drep-id`
- `fix/312-fixed-drep-ids-being-reversed`
- `chore/567-bumped-cardano-node-version-to-9`
- `docs/88-tweak-contributing-pr-template-codeowners`

### Commit Messages

Please make informative commit messages! 
It makes it much easier to work out why things are the way they are when you’re debugging things later.

A commit message is communication, so as usual, put yourself in the position of the reader: what does a reviewer, or someone reading the commit message later need to do their job?
Write it down!
It is even better to include this information in the code itself, but sometimes it doesn’t belong there (e.g. ticket info).

Also, include any relevant meta-information, such as issue numbers.
If a commit completely addresses a issue, you can put that in the headline if you want, but it’s fine to just put it in the body.

Here are seven rules for great git commit messages:
1. Separate subject from body with a blank line
2. Limit the subject line to 50 characters (soft limit)
3. Capitalize the subject line
4. Do not end the subject line with a period
5. Use the imperative mood in the subject line and suffix with ticket number if applicable
6. Wrap the body at 72 characters (hard limit)
7. Use the body to explain what and why vs. how

There is plenty to say on this topic, but broadly the guidelines in [this post](https://cbea.ms/git-commit/) are good.

#### Rationale

Git commit messages are our only source of why something was changed the way it was changed.
So we better make the readable, concise and detailed (when required).

### Merge Commit MRs and Rebase Branches on top of the Branch You Started From

When closing branches / MRs use merge commits, so we have a history of MRs also in the git history.
Do not merge the branch you started from (`dev` or `release/2.0.0`) into side branches, instead rebase them on top of it.
Try to keep branches up-to-date with the branch they started from (not strict requirement though).
Once merged, please delete the branch.

**Tip:** In GitLab, use the MR's Merge button (merge commit) to merge.
If a branch is outdated, rebase it onto the target branch locally
(`git pull --rebase origin dev`, or `origin release/2.0.0` for
`release/2.0.0` work) and force-push your branch — do not merge
the target branch into your feature branch.

#### Rationale

Keeping branches ahead of the branch they started from not only make the git history a lot nicer to process, it also makes conflict resolutions easier.
Merging that branch into a side branch repeatedly is a good recipe to introduce invalid conflict resolutions and loose track of the actual changes brought by a the branch.

### Versioning 

Not all releases are declared stable.
Releases that aren't stable will be released as pre-releases and will append a -pre tag indicating it is not ready for running on production networks.

### Changelog

During development, on every PR;
- Make sure `CHANGELOG.md` is kept up-to-date with high-level, technical, but user-focused list of changes according to [keepachangelog](https://keepachangelog.com/en/1.0.0/).
- Add entries under `## [UNRELEASED]` only; do not put a version on it. The release job dates and versions that section.
- Use [Conventional Commits](https://www.conventionalcommits.org/): `fix` releases a patch, `feat` a minor, and `!` or a `BREAKING CHANGE:` footer a major. Each merge to `main` with such commits is tagged and released automatically, then merged back into `dev` (see `docs/specs/semver-release.md`).

### Public API

Other people build on `/v1`, so a change to public data or schema updates its definition in `backend/src/public-api/` in the same merge request, or the description says why not.

- Run `pnpm openapi` in `backend` and commit the new `openapi.json`. CI fails when it is out of date.
- An addition, such as a field, a route or an optional input, gets a line in `CHANGELOG.md`.
- Removing or renaming something, changing its type or asking for a new input breaks people's apps. CI refuses it after the first release that has it, and it needs `/v2`.
- Never let a stake address in or out. The full rules are in [the spec](docs/specs/901-public-api-contract.md).

### Style Guides

#### React

Please see React Style Guide.

#### CSS in Javascript

Please see CSS in Javascript Style Guide.

#### CSS / SASS

Please see CSS / SASS Style Guide.

#### Haskell

TODO

## Development Processes

### Developer workflow 

<!-- CHANGE TO HOW THE PROJECT NEEDS -->

- Choose ticket/issue to work on from the project, move ticket from `todo` to `in progress`.
- Create a [well named](#branch-naming) branch from the branch the work belongs to, add changes, then make a merge request back to that same branch: all new `release/2.0.0` work branches from `release/2.0.0` and merges back into it; fixes for the currently live site branch from `dev` and target `dev`.
- If the changes are not ready for review then feel free to create a draft PR, and link this to the ticket/issue.
- Developers should review each other's merge requests.
- Feature branch pushes and merge request pipelines only run checks: frontend formatting, lint, and type checks (`test_frontend`), Vitest (`test_frontend_unit`), production Chrome, backend and queue tests, and chart checks. An open merge request normally replaces the source branch push pipeline. See [frontend checks](frontend/README.md#running-tests). Review failed jobs before merging.
- Pushes to `dev` run checks before building and deploying to Preview. Pushes to `main` skip checks, build and deploy to Preview, and then offer a manual production deployment. Deployments use the images from that pipeline. Release back-merges from `main` to `dev` do not repeat CI.
- The ticket status can then be moved ticket to `in QA` making sure that the MR/branch has been added to the ticket/issue as a comment.

### QA Workflow

> The long-lived branches are `dev` (the Preview site), `main` (mainnet, the
> production site) and `release/2.0.0` (all new 2.0 work branches from it and
> merges back into it). There is no `test` or `staging` branch or environment:
> QA and the PO both check on the Preview site. `staging` below is a ticket
> status only.

- Choose ticket from `in QA`.
- Check that the ticket's changes are merged into `dev` (a fix to the currently live site).
- Confirm that the `dev` pipeline automatically deployed the change to Preview.
- The QA tests the Preview site against the ticket.
- If QA agrees that the code is good, end-to-end and performance tests are run against the Preview site.
- If tests pass, QA moves the ticket to `staging` status: it is ready for PO check.
  
### PO Workflow

- Choose ticket from `staging` status.
- Compare the deployment on the Preview site to the contents of the ticket.
- If the deployment has been satisfied via the Preview site, PO comments on the ticket to be included in next release.

### Tech Lead Workflow

- Bundle the staging status tickets together into a new tag.
- Merge the `dev` branch into the `main` branch (`main` is promoted, never committed to directly).
- Deploy tagged build to production (mainnet).
- Move tickets from staging status to done status.
