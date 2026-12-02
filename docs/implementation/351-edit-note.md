# #351 Edit note and owner controls

Started at 2026-12-02T08:29:19Z. Target `release/2.0.0`.

## Sources and precedence

Read ticket #351 and every comment; linked #242/#335/#340/#347/#349/#352–355 and comments. Current root AGENTS/CLAUDE, CONTRIBUTING, README, stack decisions 07, notes spec 08, #349 implementation notes, CI, frontend design tokens and installed UI SDK beta.10 docs apply. `.claude` constitution/spec paths and `.spec` are absent in this clone; ticket + merged notes specification are the implementation spec. No adjacent project-specific guidance in this isolated clone. Ticket's release target overrides generic dev contribution advice. SDK owns widget behaviour over generic native-dialog guidance. Graph is behind recently merged components; impact calls unresolved/UNKNOWN, supplemented by source references.

Penpot get-page inspection of board eec6325b-15df-504a-8259-9492753a6af5 (page e56525ae-f41f-5d22-a4da-5367b508198b) reads the actual title/status/fields/side-card/button copy. Reuse shared token-driven Write a note shell. Phone title is type-title-xl (28/36), overriding older drawings. Rendered design parity must be separately recorded.

## Requirements and slices

- R1 Owner-only server read before rendering any fields; non-owner unavailable, session changes clear fields.
- R2 Stored fields, publication/edit dates and sharing status; shared editor fields/preview/uploads/tags, Save changes / Save for only me, Cancel to note; no second notification on edit.
- R3 Delegators → everyone warning with real recursive response count and explicit SDK confirmation; safe initial focus, focus containment, Escape restores delegators, dismissal blocked in flight, single write.
- R4 Narrowing explains copies cannot be recalled, without confirmation.
- R5 Versioned editable-only update; saving/status, failure retains text, conflicts/deletion never overwrite and offer current version.
- R6 First publication (publishedAt null → shared) uses Note published; otherwise Changes saved; edited date remains visible.
- R7 Owner-only audience link to sharing, Manage/Edit mobile and desktop, existing merged rationale chooser with private/permanent explanation; private interactions explanation.
- R8 Message files English only, SDK interactions and design tokens, one h1 at 28px on phone; unit/agent/browser coverage.

Contract: GET notes/:id/single?ownerOnly=true is the authority, never a public read followed by a client check. Version and immutable metadata are validated at read. POST notes/:id/update contains notePayload editable fields + loaded version only. Backend owns publication/Timeline/notification atomicity (#340); no duplicate frontend notification mutation. Drafts version-scoped to prevent applying old work over a newer server version. #352 owns Delete; no dead placeholder. #335 is present, reuse its chooser.

Slices: contract; shared editor/edit authorization and transition states; owner cards/success receipts; regression verification and full-diff review. No merge/deploy/remote CI monitoring.

## Verification and review, 2 December 2026

- Current target fetched and rebased before first push: `219640f4`. Feature contracts `485829e3`, implementation `282b0378`, review corrections `05cc69bd`, storage test `69fec544`.
- Node 26.13.1, pnpm 12.21.0. Frontend `pnpm test --maxWorkers=6`: 293 files / 2,826 tests pass. `pnpm typecheck`, `pnpm lint` (0 errors, 82 existing warnings) and `pnpm format` pass. The touched shared composer retains its existing React Hook Form compiler warning; no rules/baselines weakened.
- Disposable PostgreSQL 17 on loopback, all SQL test URLs configured only in the verification process. Backend: 130 files / 1,324 tests pass, production typecheck/build pass. Queue: 28 files / 279 tests pass, build passes. No deployed/shared data touched.
- `pnpm test:note-composer-browser` builds the production app and runs both Write a note and Edit note: 18/18 pass. Write at 320/375/768/1280/1536 light/dark; Edit at 375/1280 light/dark plus conflict and first-publication recovery. Edit checks one h1 at 28px on phone, recursive response count, keyboard focus safe action / Tab containment / Escape / return to sharing, decline then confirm, one versioned request, Changes saved vs Note published, reflow and axe serious/critical scans. These are local HTTP/session fixtures, not a real wallet or deployed API.
- First tests: 7/8 edit acceptance tests failed before implementation. Retry-isolation regression failed before its fix. The final retained tests cover that regression, owner-only denies, loaded-version validation, session-switch removal, restored/rejected/stale drafts and refused storage feedback.
- Existing browser fixtures gained explicit response/reaction stubs after #348, and screenshots select the visible page because Next retains hidden route trees. No failure suppression or retry inflation.
- Inline `/lido-pr`: OCR 1.13.13, all 21 changed files (including four excluded test files) reviewed, none skipped. Fixed: cross-form request receipt removal, functional draft restoration, stale-version device drafts, legacy unused form, missing edit-specific draft words, nested ternaries and success-receipt storage fallback. Final review has no remaining findings. Graph detect_changes could not reach this isolated checkout from its remote repository; it is not a clean graph result. Source-reference/diff review supplements it.
- Rendered phone light editor, desktop dark editor and phone sharing dialog inspected: hierarchy, readable token contrasts, controls, spacing and wrap fit. The draft wording seen in the first render was corrected to “until you save” and browser renders regenerated. Full pixel-perfect Penpot parity, screen-reader certification and real Preview acceptance (#355) are not claimed. Companion impeccable-design skill unavailable.

## Scope and release

Delete remains in #352 as required, without a dead control. Existing #335 rationale chooser is reused; private-note explanation leaves the note private. Other languages remain #354. The API owns Timeline changes and one first-publication notification. No new environment/config/migration steps. Manual pipeline jobs are release operations, not review gates; `app-preview`, main-only `production` and optional `weblate_screenshots` are untouched. Remote CI is not checked. No merge or deploy authorized/performed.

Full test runners use six workers; the browser is one process. Typecheck is serialized after production build because Next regenerates `.next/types` (a concurrent attempt failed for that reason, then passed separately). One inherited claim-proof failure before rebasing disappears on the current target; database-dependent suites pass with the disposable PostgreSQL enabled.

Whole-app HTTP verification also passes: `pnpm --dir backend test:e2e --maxWorkers=1`, 7 files / 92 tests. Required local settings include the isolated DATABASE/REDIS addresses, all test-database URLs, a throwaway encryption key and an HTTPS PDF_BASE_URL pointed at loopback (no upstream calls). Serialized because full-app boot runs migrations on the disposable public schema. No application changes were needed for the initial environment-only failures.

The 2.0.0 unreleased version stays fixed for this release train; the user-focused changelog entry is added without inventing a per-feature release bump. Native Development-branch linkage is not created: the current instance-specific closing pattern was not established. A documented non-closing `Related to`/Refs relationship is used and its appearance in the issue's related-MR API is checked instead.

| Requirement | Retained evidence | Implementation |
| --- | --- | --- |
| R1 | getEditableNote.test.ts; navigation/noteForms.test.tsx; backend note-access HTTP tests | 485829e3, 282b0378 |
| R2 | NoteEdit.test.tsx; NoteComposer.test.tsx; Notes/editNote.cy.ts | 282b0378, 05cc69bd |
| R3 | NoteEdit.test.tsx; Notes/editNote.cy.ts | 282b0378 |
| R4 | NoteEdit.test.tsx | 282b0378 |
| R5 | NoteEdit.test.tsx; navigation/noteForms.test.tsx; getEditableNote.test.ts | 282b0378, 05cc69bd |
| R6 | NoteEdit.test.tsx; Notes/editNote.cy.ts; backend note-writer SQL tests | 282b0378, 05cc69bd, 69fec544 |
| R7 | NoteOwnerActions.test.tsx; NoteReading.test.tsx; ProfileNotesTab.test.tsx | 282b0378 |
| R8 | NoteEdit.test.tsx agent check; Notes/editNote.cy.ts axe/focus/reflow/h1; full frontend static gates | 282b0378, 05cc69bd |
