# Global Notes summary delivery (#407)

Target: `release/2.0.0`. No deployment, migration, new environment variable or handle resolver.
The canonical response and paging contract is [spec 08, global list API](../specs/ui-ux/08-notes-and-publishing.md#global-list-api-contract-407).

## Requirements and slices

| ID  | Requirement                                                                  | Retained evidence                                                                                                                |
| --- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Typed compact cards, canonical author/name/image fallbacks and dates         | `backend/test/note-access.e2e-spec.ts`: exact keys, sanitized excerpt, counts, metadata fallback and viewer flags                |
| R2  | Reuse #338's session-derived rule before count/page; fail closed             | Same suite: all readers, forged query/body keys, expired/revoked sessions, stale index, live changes and provider failure        |
| R3  | Ten-note stable newest-first pages, readable total, end info and restoration | Same suite: 20/22/23 reader fixture, every numbered page, 10/10/3, both cursor directions, zero/excessive pages and changed data |
| R4  | No full content/thread/global-statistics hydration; bounded summary queries  | Same suite: one anonymous list statement, exact projection, child counts, no voter/title leaks; legacy response panel test       |
| R5  | Validation, client agreement, spec update and release boundaries             | `note.validation.spec.ts`, `getNotes.spec.ts`, `reactions.test.ts`, `LegacyNoteSummary.test.tsx`, `queryCompatibility.test.tsx`  |

Contracts were committed before implementation. Integration slices are backend projection/paging, typed frontend compatibility, then spec and verification. New tests were run red before implementation; existing session policy and excerpt utility are reused. The legacy list gets four compact reaction-count rows with per-session flags, not one row per reaction; responses load only when opened. No new screen, controls or styling were introduced.

## Sources and decisions

- Ticket #407, all discussion notes and linked #338/#392/#408, related #339/#363 and merged design MR !588/discussions; #338's implementation MR !671.
- Root AGENTS/CLAUDE/README, backend/frontend READMEs, dependency-upgrade notes, spec 08 section 3.1, release-stack decisions 07 and backend validation contract; profile-note SQL/card/excerpt, note writer and guarded upload patterns.
- The root guide references `.claude/docs/project-constitution.md` and `.claude/docs/specs`; neither exists in this checkout. No `.spec` or adjacent applicable guide was present in the isolated project directory. Current tracked `docs/specs` supplied the specification.
- `page=n` is the nth bounded page, not n×10 summaries in one response. Restore the prefix with the spec's clamped sequence. This conservative default was disclosed in the question window; #409 owns browser integration. Newest uses publication time with a creation fallback; edits do not change it.
- Metadata presentation does not grant access. No optional handle is emitted. #339's profile figures and permissions/detail/upload protections are unchanged. #410 still owns incomplete design/viewer, final visual, accessibility and linguistic acceptance.
- The remote GitNexus index did not contain newer helpers. Indexed this isolated checkout locally (1.6.12, FTS unavailable) and used local impact/change analysis plus direct caller searches. Repository/service/client changes are low risk; framework/JSX dispatch is not fully represented by call edges.

## Local verification

Runtime: Node 26.13.1, pnpm 12.21.0; frozen lockfile installs. Disposable PostgreSQL 17 on loopback only. No live chain/provider call: delegation fixtures supply live transitions. Vitest used at most eight simultaneous test workers: frontend six plus backend two; other suites six or fewer. Single-connection temporary-table suites serialize their fixture data within each file.

- Backend unit/SQL: 1,235 pass, two pre-existing claim-message proof failures (1,237 total). The same two tests fail on the untouched target in a detached baseline checkout. No claim code, fixture, dependencies or test discovery was altered.
- Backend full e2e: 86 pass; an entirely commented-out claim file has no suite, and full-app `/healthz` cannot start without its configured application DB/Redis. Five other suites pass. Focused note/profile acceptance: 37 pass.
- Frontend full unit: 2,731 pass in 281 files. Queue full unit/SQL: 265 pass in 25 files.
- All three packages: type checks, lint (existing warnings, no errors), full formatting and production builds pass. Backend production typecheck passes separately.
- Exact red/green commands and results are preserved in the MR Verification section. No tests were skipped or weakened to make this change pass.

## Review and release

Review the complete target-to-feature diff, including docs/tests excluded from OCR's default list. Remote CI is **not checked**; no remote job is triggered, retried, approved or watched manually. The pre-existing full-suite failures prevent claiming an entirely green repository; record them prominently in the MR.

Human-only release checks: existing `app-preview`, then session-specific API and lazy-response smoke checks; `production` after promotion to main. Those shared release deployments are not billed again for this feature. `weblate_screenshots` is not required for this data-only contract. No indexer deployment is needed. Native-viewer/final visual/locale approval remains #410, not evidence supplied by this MR.
