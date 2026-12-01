# Remove MUI Lab (#402)

Started 2026-12-01T08:22:05Z. Base/target: `release/2.0.0`.

## Contract

| ID | Requirement | Verification |
| --- | --- | --- |
| R1 | No MUI Lab dependency or locked package remains | `muiLabRemoval.test.js`, frozen install |
| R2 | No source imports or obsolete Timeline components/legacy exemptions remain | `muiLabRemoval.test.js`, `emotionLegacyList.test.js`, ESLint |
| R3 | Keep the rebuilt Timeline and its states unchanged | Timeline entry/state/hook tests, full frontend tests, typecheck and build |

No shared API/type changes. One dependency-cleanup slice; retain Material and
Emotion for the screens that still use them. Keep the existing Lab import ban.

## Sources and decisions

Read #402 and all notes, directly linked #329/#330 and their notes, AGENTS.md,
CLAUDE.md, CONTRIBUTING.md, root/frontend READMEs, release stack decisions,
Timeline implementation contracts, spec 07 Timeline rules and frontend CI config.
The referenced `.claude/docs` constitution/spec directory is absent; the tracked
stack specification and ticket define this cleanup. No additional nested guides,
untracked project guidance or external plan was supplied in this fresh checkout.

The three old Lab files and their legacy-list entries were already removed by
the Timeline rebuild. Do not recreate or edit them merely to delete them again.
Those prerequisites are integrated, although their separate historical coverage
and production-performance acceptance gates are still open. Removing an unused
UI dependency does not certify those gates or authorize deployment.

The ticket explicitly targets release/2.0.0 and scopes this to Lab cleanup; no
Timeline redesign, message keys, other package upgrades or runtime behaviour
changes. Existing pnpm/Vitest decisions supersede its older Yarn wording.
No native auto-closing development link is created; retain a non-closing Refs
reference and report native association as unverified. No project settings change.

## Verification

The new dependency guard must fail on the original manifest/lockfile, then pass
after removal. Run frozen install, frontend format/lint/typecheck/full tests/build.
Run existing Timeline browser checks where the local browser runtime is available.
Review the full diff inline against lido-pr and repository review rules; no remote
CI triggering, watching, merging or deployment.

## Local results

- New guard first failed on the installed Lab dependency; after removal all three
  checks passed (two remain after review fixes). Existing legacy-list test also passes.
- Frozen install passes with Node 26.13.1 and pnpm 12.21.0. Lock diff removes only
  Lab's importer, package and resolved snapshot; no unrelated version changes.
- Full frontend format, lint (0 errors, 96 existing warnings), application and
  Cypress type checks, 239 test files / 2,262 tests and production build pass.
- Production fixture browser harness passes script-stripped public SSR and all
  26 Timeline/reflow/state journeys. Both build-time and harness API use loopback
  port 55442; no live API or wallet transactions. No component or CSS changes.
- GitNexus detect_changes rejects this isolated clone because it is not the
  connector's indexed worktree. No existing function/class/method was edited;
  direct diff review and package guards supply the applicable scope evidence.
- Keep UNRELEASED at 2.0.0, matching the in-progress release and prior cleanup
  convention. This is dependency maintenance, not a new feature or bug fix;
  no feature-development time entry is added.

## Review fixes

- The guard no longer pins the three deleted Timeline file paths. The source
  scan already rejects any Lab import, including in legacy-exempt files, and
  `emotionLegacyList.test.js` rejects legacy entries for missing files; pinning
  the names only blocked reusing them for Lab-free code. R2 is verified by the
  remaining two guard checks, the legacy-list test and ESLint.
- Spec 07 S3 now records the removal and the guard test.
