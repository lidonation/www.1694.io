# Frontend CI checks (#368)

The contract below describes the original rollout. For the current clean-store
check and maintainer rollout, see [Merge gate rollout](#merge-gate-rollout).

Source: [work item #368](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/368),
including its 21 November 2026 pnpm/Vitest amendment, and
[stack decisions S8/S9](07-release2-stack-decisions.md).
Target: `release/2.0.0`. The older `dev` stack requires a separate rollout MR;
this MR does not upgrade or change `dev`.

## Contract

- R1: `test_frontend` is an automatic, non-optional `test` job for merge request
  events targeting `release/2.0.0` or `dev`, and pushes to those branches only.
  No manual, scheduled, tag or `main` run is added. A failed job does not enforce
  merge blocking while the project's "Pipelines must succeed" setting is off;
  this work does not change that setting.
- R2: Node `26.13.1-bookworm` and pnpm `12.21.0` match the package runtime and
  package-manager pins. Empty services, before_script, needs and dependencies
  isolate the job from Docker-in-Docker, deploy setup and build artifacts.
- R3: One frozen frontend install retains approved lifecycle scripts but skips
  the Cypress desktop download. Cache the pnpm store inside the project, keyed
  on the frontend lockfile and build-approval settings. Set a 20-minute timeout;
  measure install plus checks locally, aiming for less than 10 minutes.
- R4: Run formatting, lint, typecheck and the full Vitest suite with at most six
  workers. Lint errors fail; warnings do not. Typecheck includes the application
  and the separate Cypress TypeScript project. No skipped tests, softened rules
  or coverage thresholds are introduced.
- R5: Run offline configuration regression checks in `test_shared_gateway`.
  Detect a missing/commented/optional job, changed branch rules, missing checks,
  unsafe inheritance, runtime/cache drift and swallowed command failures.
- R6: Document the commands, job name, branch rollout boundary and measured
  baseline in the MR; update contributor instructions and roadmap.

One job amortizes installation cost. `dev` still uses Yarn/Jest and lacks a
`typecheck` script: do not cherry-pick this pnpm job unchanged into that branch.
Cypress browser execution belongs to #366. Remote failure-injection MRs and
remote CI triggering are not performed by this workflow; equivalent local
failure injections and offline rule checks provide evidence without extra MRs.

## Tests

`python3 ci/tests/frontend-checks.test.py` parses the actual YAML and checks R1–R5,
including representative success/failure propagation through its script. Run
frontend format, lint, both TypeScript projects, Vitest and production build.
Locally inject a lint error, application type error, Cypress type error and a
failing assertion separately, verify nonzero exits with file diagnostics, then
remove the injections. Report branch baseline counts, timings and limitations
without claiming a remote pipeline ran.

## Merge gate rollout

[Next Audit #696](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/696)
updates the contract on `dev`: `test_frontend` uses a fresh Git clone and no
restored cache; `test_frontend_unit` retains its existing store cache and the
four `ui-chrome-tests` shards are unchanged. The frozen lockfile and dependency
security policy apply to all eight jobs. See the [local preflight](../../frontend/README.md#clean-dependency-preflight).

GitLab gives MR pipelines precedence over branch pipelines for its
[successful-pipeline merge check](https://docs.gitlab.com/user/project/merge_requests/auto_merge/#require-a-successful-pipeline-for-merge).
The release `main` → `dev` MR now has the same required test jobs as a normal
MR, with no build, release or deploy jobs. The release hook requests auto-merge
only with the strict check enabled and a current detached MR pipeline; see the
[release contract](semver-release.md#test-cases). The follow-up back-merge push
still does not redeploy.

### Maintainer rollout

1. In a non-deploying test project on the same GitLab instance, use the same
   CI config on `main` and `dev`, detached MR pipelines, and an equivalent
   release bot. Do not copy deployment or mirror credentials. Enable
   **Settings → Merge requests → Merge checks → Pipelines must succeed** and
   leave **Skipped pipelines are considered successful** off.
2. Open a normal MR with a frozen lockfile containing a dependency that is
   still inside pnpm's release-age window. Confirm `test_frontend` fails at
   the cold install and GitLab blocks merge on that MR pipeline. Then, on the
   same SHA, repeat after the newest blocked dependency becomes eligible.
   Verify the cold install and all eight frontend checks pass, the pipeline
   succeeds, and GitLab makes the MR eligible for merge. Record the pipeline
   IDs and the merge status; a cached run or a green branch pipeline is not
   evidence.
3. Exercise the release bot's `main` → `dev` MR. Confirm it gets a detached MR
   pipeline, does not merge while the checks are pending, and auto-merges
   after the checks pass. Confirm the MR pipeline has no deployment jobs,
   the resulting back-merge commit does not start a push pipeline, and a
   superseded normal MR pipeline retains its cancellation policy.
4. After the test-project proof, land and promote the CI and release-hook
   changes to `main` before turning on the live project setting. A detached MR
   pipeline uses the source branch's CI config, including for `main` → `dev`.
   Check for any open release back-merge left by the transition; review it
   only after its current MR pipeline is green. Enable the same strict merge
   checks in the live project and read the settings back. This setting gates
   MR merges, not direct pushes allowed by protected branch policy.

Until step 4, reviewers must manually require a current successful MR pipeline
with all eight frontend checks present and green. That is not GitLab enforcement.
