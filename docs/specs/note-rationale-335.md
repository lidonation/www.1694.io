# Note reuse for vote rationales (#335)

Target: release/2.0.0. Requirements follow issue #335 and its approved
30 November design amendment; specs 07/08 supply the publishing/privacy rules.
Dependencies !671, !682 and !724 are merged. No note-editor or Notes-tab work.

## Locked contract

- `RationaleNoteSource`: an in-memory copy, id/title/sharing/text/imagesRemoved.
  Never persisted with a note, receipt, rationale or note-to-rationale relation.
- Existing note routes accept `ownerOnly=true` for the chooser and full-text
  copy. The server requires its session reader to own the target profile.
- Notes use the existing cursor page (10), full text is fetched on Continue.
- A copied source enters the existing hosting/signing flow at Review.

## Requirements and slices

R1: owner-only Timeline entry and both chooser entry paths.
R2: eligible open cast votes, null rationale only; empty/loading/retry states.
R3: newest-first notes, sharing/date, 10-more paging with focus, no preselection.
R4: server session ownership on list/copy, no cross-account stale content.
R5: full-text copy, copy/loading/gone/retry, Markdown/legacy HTML conversion,
images excluded, attachments excluded, no source-note mutation.
R6: read-only clamped review, editing independent, acknowledgement for private
sources with described disabled Publish; reset on new source, retained on edit.
R7: same hosting/transaction path, unchanged-note and sharing messages on success.
R8: six message files, glossary terms, keyboard/focus and responsive fixed footer.

Slices: contract; API/conversion; chooser/review integration; translations/tests.

## Guidance and decisions

Read AGENTS, CLAUDE, CONTRIBUTING, READMEs, stack decisions, CI, existing Notes
read policy and owner rationale implementation. Referenced `.claude` constitution
and spec paths are absent in this checkout; current docs/specs and issue apply.
No external publishing or live wallet signing is part of development verification.
Existing shared Modal/ui-sdk behavior takes precedence over vanilla-dialog guidance.

## Local verification and handoff

Use Node 26.13.1 and the pinned pnpm version. The browser harness owns and
cleans up its mock API and production server. The Notes integration tests use
an isolated PostgreSQL database with per-connection temporary tables.

```sh
pnpm --dir frontend format
pnpm --dir frontend lint
pnpm --dir frontend typecheck
pnpm --dir frontend test --maxWorkers=6
pnpm --dir frontend build
pnpm --dir frontend test:rationale-browser
pnpm --dir backend lint
pnpm --dir backend typecheck
pnpm --dir backend test --maxWorkers=6
pnpm --dir backend build
pnpm --dir backend exec vitest run --config test/vitest-e2e.config.mts \
  test/note-access.e2e-spec.ts test/profile-notes.e2e-spec.ts --maxWorkers=2
```

Set `TIMELINE_TEST_DATABASE_URL`, `METRICS_TEST_DATABASE_URL` and
`QUOTA_TEST_DB_URL` to isolated PostgreSQL for the full backend suite, and
`NOTES_TEST_DATABASE_URL` for the Notes HTTP integration tests. Never use a
shared or deployed database.

Before release, a human must publish a delegators-only note and an only-you
note as rationales on Preview, confirm their public anchors from a signed-out
session, and confirm the original visibility and text remain unchanged. The
private note must remain unavailable to a signed-out or different wallet.
Native-language review remains in Weblate. No new environment variables or
migrations are required. Manual deployment is shared release work; this MR
never triggers it or the optional `weblate_screenshots` job.
