# Browser CI (#366)

Source: work item #366 and its 21 November 2026 comment; stack spec 07 S8/S9
supersedes the ticket's Yarn commands. Target: `release/2.0.0`.

## Contract and acceptance

- R1: `ui-chrome-tests` uses pinned Node 26.13.1 / Cypress 16.3.0 / Chrome;
  installs pnpm 12.21.0 from the frozen frontend lockfile. No inherited DinD,
  setup, build dependencies or artifacts. Timeout 20 minutes, failure is fatal.
- R2: select only MR events targeting `release/2.0.0` or `dev`, and push events
  on those branches. Keep the project-wide merge setting unchanged.
- R3: build production assets, start and await the server, run Chrome, propagate
  assertion failures, retain failure evidence, and stop the server on exit.
- R4: `CYPRESS_BASE_URL` and `CYPRESS_BACKEND_URL` override Compose defaults.
  Build-time `NEXT_PUBLIC_BASE_URL_API` must equal the latter. No real backend,
  database, chain data or authorized wallet is needed for the active suite.
- R5: every discovered spec is reported as active or quarantined. One JSON list
  owns exclusions, with exact paths, reasons and restoring tickets. Unknown
  paths, duplicates and an empty active suite are errors. No scattered skips.
- R6: document commands, baseline, runtime, quarantine and split threshold;
  offline regression tests prevent silent disabling or softening of the job.
- R7: the job must also reach `dev`; a separate port is required because this
  implementation run permits only one MR. Do not claim the port has landed.
- R8: operator verifies the runner can start the pinned Chrome image, checks
  remote MR/push selection and a deliberately red assertion with artifacts.
  No manual remote CI execution or extra demonstration MR in this run.

## Test cases

CI configuration tests cover image/package pins, isolation, event/branch matrix,
cache, timeout, hard failure and artifacts. Inventory tests cover complete spec
accounting, missing/duplicate quarantine entries and all-excluded rejection.
The production Chrome run proves the active suite. A temporary broken assertion
must fail locally and produce both screenshot and video, then be restored.

## Baseline (24 November 2026)

At release `5e62e40c`, production build, Node 26.13.1, Cypress 16.3.0,
Chrome 158.0.8127.88, API unavailable: 10 specs, 24 tests, 20 passed and 4 failed
in 41 seconds. NewNote fails twice (backend/wallet); both wallet connection
specs fail at their old modal selector. Seven specs pass. Quarantine the three
failing files without changing their assertions. The no-extension flow is
tracked with wallet verification #287; note verification is #355.

The `.claude/docs` constitution/template paths named in CLAUDE.md do not exist
in this checkout. This focused spec records the ticket's actual contract instead.
