# #470 — Weblate-compatible catalog baselines

Target: `release/2.0.0`. Started 2026-12-01T11:23:00Z.

## Locked requirements

- R1: English-copy and glossary-drift guards allow stale baseline keys while
  still rejecting untracked debt and added/reintroduced baseline keys.
  `baselineChanges(actual, baseline, previous)` keeps its diagnostic shape:
  `{ untracked: string[], stale: string[], added: string[] }`.
- R2: `pnpm i18n:prune-baselines` removes only keys no longer in current debt
  from both baseline files. Preserve the five locale sets, sorted unique keys,
  two-space JSON formatting and final newline. Never add keys or edit catalogs.
  Repeated runs leave bytes unchanged. Reuse the catalog debt/glossary helpers.
- R3: Document Weblate catalog-only corrections and explicit developer pruning.
- R4: Verify the !726 Swahili `shell.pulse = "msisimko"` case with its key
  still in the English baseline; also cover glossary alignment, new English
  copies and growing baselines. Do not edit the Weblate-owned branch.

Slices: contract; guard policy and regression tests (R1/R4); prune command,
fixture tests and guide updates (R2/R3); full local verification and review.

## Sources and decisions

Read #470 and all comments, linked #461 and its comments, !726 description,
threads and diff; root AGENTS/CLAUDE/README/CONTRIBUTING, frontend README,
localization guide, specs 459, frontend CI and release-stack decisions, catalog
helpers/tests, package scripts, Vitest/TypeScript/ESLint/Prettier and CI config.
Bounded hidden/ignored discovery found no `.spec` or `.claude` constitution,
spec template or additional scoped agent guide in this fresh checkout or its
project parent. This ticket supplies the current specification. R1 supersedes
spec 459 R5's stale-entry rejection; all other guards remain.

Default raised in the question window: stale entries are allowed on direct
release pushes too. A branch-specific failure would still require an extra
baseline commit before merging a Weblate correction. Pruning is explicit, not
a CI writer or release gate. No runtime, translation, glossary-term, backend,
CI configuration, Weblate configuration, merge or deployment changes.

!726 is already merged; its Swahili correction is in the target checkout while
the baseline still lists the key. Its catalog-only case is replayed locally; no
remote rebase/pipeline success is claimed.
GitNexus cannot find baselineChanges (risk UNKNOWN); local caller/diff review
is required instead. Native development association is unverified unless a
safe non-closing relationship can be established; textual Refs alone is not one.

## Local verification and limitations

- Retained tests demonstrate stale English/glossary diagnostics are allowed,
  untracked/added keys still fail, and pruning is remove-only, preserves all
  locales and bytes on repeat runs, and rejects malformed inputs before writes.
- Replayed !726 locally with Swahili `shell.pulse` translated and still listed
  in the baseline, comparing with `1f30dc33^`: message suite passes. Changing
  Swahili Preferences title to English fails; adding its key to the baseline
  also fails. All temporary catalog/baseline edits were restored. The real
  prune CLI removed one stale Swahili key, then removed zero on a second run;
  its output was restored so this MR changes neither catalogs nor baselines.
- Frontend format, lint (0 errors, 95 existing warnings), both TypeScript
  projects, all 2308 unit tests and production build pass with Node 26.13.1/pnpm
  12.21.0.
- Backend/queue format, lint, types and builds pass. SQL tests use disposable
  PostgreSQL 17 databases, six workers per suite, packages run sequentially.
  Queue: 223 passing. Backend: 1046 passing, one pre-existing failure in
  `voter-impact.service.spec.ts` (automatic impact API contract aggregate
  expectation). The isolated failing test reproduces with backend sources
  byte-identical to the release target. No unrelated backend fix is included.
- GitNexus detect_changes sees its server checkout, not this isolated clone
  (reports zero despite local changes). Local full-diff/caller review supplies
  scope evidence, not a clean graph claim. OCR 1.13.13 supplies review rules;
  all changed files, including its excluded tests, are reviewed inline.
- Native development association is unverified: the host's auto-close setting
  is enabled and no safely verified non-closing Development workflow was
  established. Keep textual Refs only; never closing keywords.
- Remote CI is not checked or manually triggered. Existing `app-preview` and
  `production` jobs stay manual, untouched, and are not needed to verify this
  test/tooling-only change. No merge/deployment, new dependency or ops step.
- Not logged: fix. No billable development/review/go-live entry for this task.
