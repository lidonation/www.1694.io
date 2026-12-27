# Weblate screenshot capture (#463)

## Contract

Target: `main` (`release/2.0.0` until 2.0 shipped). English running-site captures at 375 and 1280 px,
backed by the existing isolated profile, directory, Timeline and Votes fixture
runners. Screens are named by suite, state and width, never by a timestamp.
Capture builds are test artefacts, never deployable images.

- R1: Reuse fixture runners and record formatted message keys only in capture mode.
- R2: Pair each English PNG with its visible rendered keys in a versioned manifest.
- R3: Create or replace screenshots by stable name in the configured English
  Weblate translation, and reconcile their unit associations by dotted JSON context.
- R4: A manual job on protected `main` captures then uploads, with its token
  supplied only to the upload process; serialize uploads to prevent duplicate creation.
- R5: Reject incomplete runs: both widths for each state, Timeline coverage, and
  all `governanceReference` and `preferences` leaves represented at each width.
- R6: Normal production chunks contain no capture runtime or capture endpoint.

Manifest v1: `{version: 1, screenshots: [{name, file, width, keys}]}`.
`file` is relative to the manifest directory, `name` includes the width, and
`keys` are sorted, unique dotted English catalog keys. Preflight rejects invalid inputs before any upload:
validate local coverage, files, remote contexts and name uniqueness before writing.
HTTP failure can leave a partly updated run. A rerun converges by name and reconciles
associations; it does not duplicate screenshots. The CI resource group serializes writers.
No fuzzy matching against English source strings.

## Sources and boundaries

Read #463, both linked issues (#461 and #336), their discussions and the #336
translation amendment, repository AGENTS/CLAUDE/CONTRIBUTING/README, localization
foundation, release stack decisions and existing browser fixture code. The
`.claude` constitution/spec paths mentioned in CLAUDE.md are absent in the clone;
the ticket and this contract are the implementation specification. No adjacent
project instructions were present in this isolated checkout.

The Weblate unit screenshot association requires Weblate 2026.10 or later.
The REST payloads and image replacement route were checked against Weblate's
upstream `weblate/api/views.py`, `serializers.py` and `docs/api.rst`. On
1 December 2026 the deployed public API answered anonymous reads: the
`1694-io/interface` English translation listed 1,402 units with dotted contexts,
the component had no screenshots yet, and `units/<id>/screenshots/<id>/` was
routed (405 on GET), so the instance runs the 2026.10 association API. Live deployment, reviewer approvals and the #461 trial remain separate.

## Implementation and local evidence

The formatter hook delegates unchanged ICU/rich output to the pinned original
formatter. It is installed only with `WEBLATE_CAPTURE=1` in the webpack fixture
build. `.capture.ts` and `.capture.tsx` endpoints/pages are opt-in extensions.
The ordinary production build was checked across 233 executable chunks and its
route manifest: neither runtime marker nor capture endpoint is present.

Local Chromium capture: 122 PNGs, 61 paired states, all mandatory namespace leaves
represented at both widths. Profile/component/locale/wallet journeys: 38 tests;
directory: 6; Timeline: 2; Votes and new rationale dialogs: 5. Captures contain fixture data, including
component-state galleries for rare and not-yet-default states. No live chain,
wallet signing, community language approval or deployed screenshot acceptance is
claimed. The exact combined orchestrator has not been run as one command; its
four constituent fixture commands and final manifest gate passed separately.

The capture setup exposed two stale fixture assumptions. The profile SSR guard
now checks asserted owner states and edit links instead of banning every `aside`,
which incorrectly rejected the newer Timeline/Votes context. The Votes fixture
clock is fixed to its record timestamp instead of becoming stale with wall time.

Frontend unit suite: 2,306 passing tests in 244 files (6 workers), including 9
capture regression tests. Types, lint (0 errors, existing warnings), formatting
and normal production build pass. Disposable PostgreSQL unit/SQL suites: backend 1,046 pass and one fails on
the untouched target as well (`voter-impact.service.spec.ts`, old aggregate
expectation); queue 223 pass, with no skips. HTTP: 81 pass, with existing app
bootstrap timeout and empty claim-suite blockers. Service lint, formatting and
compilation pass. These unrelated backend failures are not hidden or weakened. CI YAML contracts include the manual/protected/serialized upload boundary
and the new side-effect job's non-interruptible policy.

GitNexus's registered index does not inspect this isolated checkout: impact was
UNKNOWN and change detection returned zero despite the local diff. No graph-based
safety claim is made; use the full-diff review and local verification instead.

The latest release reconciliation includes #461 documentation, the Weblate
Swahili trial and #334 rationale dialogs. Capture coverage now includes ownership,
delegation review/signing/results, profile hosting/submission and the new rationale
Write/Review/discard states. Removed only the stale `sw/shell.pulse` English-debt
entry after the trial translated it; no translation was changed.

Live blocker: the project had no Weblate CI variables when checked. No credentials
were fabricated or requested in chat, no variables or protected-branch settings
were changed, and no live upload was attempted. The documented component is deployed and its public read API answers; a scoped
screenshot token and first authenticated acceptance run are still required. The protected manual job and its reviewer-view rerun
check remain for a human; remote CI is not checked and no job is triggered here.
