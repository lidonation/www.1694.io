# Automated semantic versioning

Goal: every merge to `main` that carries releasable commits produces a semver
tag, a GitLab Release, a dated `CHANGELOG.md` section and matching package
versions, then flows the release commit back into `dev` without a person
pushing to protected branches.

- R1: A `release` CI job runs semantic-release on push pipelines for `main`
  only. It never runs on tags, merge requests, other branches, or on the
  release commit itself (`chore(release): …`), so releases cannot loop.
- R2: The version comes from Conventional Commits since the last `v*` tag:
  `fix` is a patch, `feat` a minor, `!` or a `BREAKING CHANGE:` footer a major.
  Commits with no release type produce no release and no side effects.
- R3: `CHANGELOG.md` stays hand-written (Keep a Changelog). Contributors add
  entries under `## [UNRELEASED]`. On release that heading becomes
  `## [vX.Y.Z](https://github.com/lidonation/www.1694.io/releases/tag/vX.Y.Z) YYYY-MM-DD`
  with its entries kept, and an empty `## [UNRELEASED]` section is opened above
  it. A release is refused before any tag or push when the heading is missing.
- R4: `backend`, `frontend` and `queue-backend` `package.json` versions are set
  to the release version, changing only the `version` value.
- R5: semantic-release commits `CHANGELOG.md` and the three `package.json` files
  to `main` as `chore(release): X.Y.Z`, tags `vX.Y.Z`, and creates the GitLab
  Release with generated notes. The commit message is the subject alone: notes
  quote commit subjects, and a quoted `[skip ci]` would skip the release
  commit's pipeline. That pipeline must run so its images carry the new
  `APP_VERSION`.
- R6: After a release the job opens (or reuses) a `main` → `dev` merge request
  and merges it without waiting for a pipeline. Workflow rules suppress that MR
  pipeline and the resulting release back-merge commit's push pipeline; ordinary
  `dev` pushes and explicitly requested pipelines still run. When the merge is
  blocked, the job warns and leaves the merge request open for a maintainer.
  GitLab merge policies (including required successful pipelines) must allow the
  merge; the hook does not bypass project protections.
- R7: The job needs a masked, protected `GITLAB_TOKEN` CI variable: a project
  access token with Maintainer role and `api`, `write_repository` scopes. When
  it is missing the job fails with a message naming the variable.
- R8: Release tooling is pinned exactly with a frozen pnpm lockfile in
  `ci/release/`, installed with the repository's pinned pnpm, on the same Node
  image the other CI jobs use.

The first automated release must be 2.0.0: the change that introduces this job
carries a `BREAKING CHANGE:` footer for the removal of chain-data sync.

## Test cases

Offline tests in `ci/tests/release.test.py`:

- Preparing 2.0.0 renames the `UNRELEASED` heading to the dated, linked
  version, keeps its entries under it, and opens an empty `UNRELEASED` section.
- Preparing bumps the three package versions and leaves every other byte alone.
- Verifying fails without an `UNRELEASED` heading and passes with one.
- Back-merge creates and merges a `main` → `dev` merge request against
  a local fake GitLab API; reuses the open one on `409`; fails without
  `GITLAB_TOKEN`.
- CI and semantic-release config satisfy R1, R2, R5 and R8.
