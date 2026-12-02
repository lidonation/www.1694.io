# Write a note (#349)

## Contract and scope

Target: `release/2.0.0`. Route: `/dreps/workflow/notes/new`.
The server derives ownership from the session; create payloads use `title`,
`content`, `tag`, `visibility`, `links`, `attachments` and `idempotencyKey`.
Reuse #340 validation/idempotency, #343 upload receipts and #344 `UserMarkdown`.
Draft recovery/leave/session-ended dialogs (#350), Edit (#351), translations
beyond English (#354) and live-wallet acceptance (#355) are separate work.
Do not change those shared flows to make this form's tests pass.

| ID | Requirement |
| --- | --- |
| R1 | One-column fields and Before you publish card; one h1 at mobile 28px |
| R2 | Title 3–255, counter; Markdown 10–50,000; shared Write/Preview renderer |
| R3 | Separate attachment rows; shared MIME/10MB policy; progress/cancel; never publish missing uploads |
| R4 | HTTPS link text/address, host rows and removal; normalized Enter/Backspace tags |
| R5 | Everyone default; three fully described sharing choices; private-save wording |
| R6 | Submit-time validation, errored-field blur checks, focused linked summary, server-title conflict |
| R7 | Locked publishing, double-submit guard, stable retry key, 30s uncertain timeout, retained work |
| R8 | Success on note page, sharing-specific banner, clear device draft only after success |
| R9 | Signed-out/no-profile/checking/unavailable states contain no form or note requests |
| R10 | Exact browser-only/site-data-loss line directly above actions in every editing state |
| R11 | English message file, UI SDK/token styling, retained automated tests |

## Sources

- Issue #349 and its system-note history, linked #242/#340/#343/#344/#347/#350/#351/#354/#355.
- `AGENTS.md`, `CLAUDE.md`, `README.md`, `CONTRIBUTING.md`, frontend README,
  stack decision spec 07, UI/UX spec 08 sections 6–8, existing ownership,
  draft, upload, writer, Markdown and note-detail contracts.
- Penpot file `567e025f-9099-812e-8008-f346ae1e37b3`, revision 3089,
  page `e56525ae-f41f-5d22-a4da-5367b508198b`, Write a note board
  `f4804e65-97f0-599c-8cda-d4e540842c77`: fields 720px, side card 300px,
  content margins 40px at 1280. Spec/issue govern updated copy and phone h1.
- Installed UI SDK skill/docs and offline Modern Web Guidance forms,
  interaction validation, accessibility and error-announcement guides.

Missing guidance: `.claude/docs/project-constitution.md`, `.claude/docs/specs`
are referenced by CLAUDE.md but absent. No `.spec` directory was found.
The tracked issue/spec are the implementation specification.
GitNexus is indexed on another checkout: its form impact has UNKNOWN risk
(no resolved callers). Text references show one route and tests. Its remote
`detect_changes` cannot validate this credential-isolated checkout; inspect the
local git diff instead and do not treat its empty output as evidence.

## Decisions

- Keep the existing account-scoped draft hook and unsaved-navigation integration;
  no new draft recovery UX in this issue.
- A timed-out or network-failed write is uncertain. Retry the exact saved request
  with the same key before editing again, preventing an edited retry from creating
  a second note after a lost response.
- Routine release deploys are shared operations, not triggered or billed here.

## Local verification and review notes

- Initial contract tests failed on the missing composer policy module, then passed.
- Full frontend run on Node 26.13.1/pnpm 12.21.0: 282 files, 2,744 tests passed
  before final SDK file-input/draft hardening; final focused/full rechecks follow.
- Backend/queue format, lint, TypeScript and build passed. With disposable local
  PostgreSQL, queue: 224 passed/41 skipped; backend: 1,065 passed/162 skipped,
  two failures in unchanged `claim-proof.spec.ts`/`claim.service.spec.ts`.
  Neither the claim implementation nor its tests are changed by this MR.
- The original NewNote Cypress suite depended on obsolete create payload and
  edit-route behavior. It now covers the real Write a note route with local
  session/API fixtures; Edit unit/navigation coverage remains in `noteForms`.
  Real-wallet and live storage acceptance are still #355, not a local fixture claim.
- `test:note-composer-browser` owns a disposable loopback HTTP API, CIP source
  cache, production build and Next process. It uses no deployed services or
  credentials. The create response is a fixture, not proof of API permissions.
- Readable success copy is keyed to the account and note ID, never a URL parameter.
  It persists for the current browser session; it does not certify current note
  visibility after subsequent edits (the note's own audience panel does that).

### Final review fixes

- Retain UI SDK state changes in the existing account draft store, not only
  native input events; request receipts retain the exact values and retry key.
- Use the shared Modal outside the editor's form for Add a link, with Escape
  dismissal and explicit focus return to its trigger. Native-dialog guidance is
  subordinate to the project's locked UI SDK component policy.
- Keep long filename/link remove controls short while retaining full accessible
  names; constrain visible tag chips without truncating their accessible names.
- A packaging recheck caught an inappropriate import of the server's Zod DTO.
  Restoring a request now derives its payload from the typed local snapshot;
  only the existing dependency-free upload contract crosses the package boundary.
  The existing Docker/compose packaging test is retained and passes.

### lido-pr-fix review fixes (2026-12-02)

- A 4xx answer (other than the title conflict) now shows its own `rejected`
  copy and unlocks editing; only an unanswered or 5xx/408 write keeps the
  "may or may not have been published" retry with the same key.
- Device drafts restore field by field: an invalid link, a stale upload type
  or a malformed field is dropped on its own instead of discarding the whole
  draft. A stored pending request stays strict, because it must be replayed
  exactly with its idempotency key.
- The publish guard is released whenever the form is still mounted.
- Sharing choices (`NOTE_SHARING`) and writer limits (`NOTE_LIMITS`) live in
  `frontend/src/lib/noteComposer.types.ts`, mirroring
  `backend/src/dto/createNoteDto.ts` without importing the server Zod DTO.
- `NoteComposerMessages` is the one provider for the English-only
  `noteComposer` namespace (page, form and note-page banner).
- The ownership-unavailable panel is titled "Write a note" so its heading and
  body are not the same sentence.

## Final acceptance

2026-12-02, Node 26.13.1 and pnpm 12.21.0:

| Check | Result |
| --- | --- |
| Frontend full Vitest | 282 files, 2,749 tests passed |
| Final focused composer/policy/ownership/navigation | 41 tests passed |
| Production browser | 12 tests passed; 320/375/768/1280/1536px, light/dark; serious/critical axe checks; link-dialog Escape/focus; long file/tag reflow |
| Frontend format/lint/application and Cypress types | Passed, existing lint warnings remain |
| Backend and queue format/lint/types/build | Passed |
| Backend full unit/SQL, all fixture database URLs enabled | 1,227 passed; 2 unchanged claim-proof failures |
| Queue full unit/SQL, disposable role with CREATEDB | 265 passed |
| Backend integration command | 83 passed; whole-AppModule boot timeout and a file with no tests prevent the command from passing |
| Queue integration command | Whole-AppModule boot timeout; not passed |
| Inline adversarial review | No remaining findings in this change; OCR 1.13.13 rules used |
| Remote CI | Not checked; no manual trigger/retry/watch |

Browser provenance: clean `a5762fae`; later `8fc41094` only removes the
unreferenced old new-note wrapper and its unused test mock. The remaining Edit
navigation suite passed again after that removal. Renders inspected: phone
light, desktop dark and Add a link. No pixel-perfect comparison or native
screen-reader/real-wallet acceptance is claimed. Penpot layout was read at
revision 3089; broader design workflow acceptance remains separate.

The backend and queue trees and lockfiles are byte-identical to the integration
branch. Their existing claim-proof failures and missing whole-app test wiring
are recorded as Ready blockers, not repaired by widening a note-editor ticket.
The MR stays Draft and #349's status stays unchanged.

Manual jobs: none for review. `app-preview` and main-only `production` require
separate release approval; optional `weblate_screenshots` is unrelated. No new
environment variable, secret, migration or deployment step is introduced.

The project enables auto-closing referenced issues. No issue-created branch or
explicit closing relationship is requested. The MR uses non-closing `Refs`;
custom self-managed closing-pattern safety is not independently established,
so native development linking is not claimed. No project setting is changed.

| Requirement | Retained evidence | Commits |
| --- | --- | --- |
| R1 | `NewNote/newNote.cy.ts` page/h1/reflow assertions | `13bdbf41`, `71c03747` |
| R2 | `NoteComposer.test.tsx`, `noteComposer.test.ts`, existing backend writer limits | `13bdbf41`, `71c03747` |
| R3 | Composer file/policy tests; browser long-file row | `13bdbf41`, `dffe1f8f` |
| R4 | Composer link/tag tests; browser HTTPS and reflow | `13bdbf41`, `71c03747`, `dffe1f8f` |
| R5 | Composer default/full radio names/private button | `13bdbf41` |
| R6 | Composer focused summary, real sizes, field blur and title conflict | `13bdbf41`, `71c03747` |
| R7 | Composer double press, 29/30 seconds, late answer, same-key remount | `13bdbf41`, `71c03747`, `a5762fae` |
| R8 | Composer success/draft clearing/three banners; browser note-page journey | `13bdbf41`, `71c03747` |
| R9 | Composer gate tests and `NewNoteTarget.test.tsx` | `13bdbf41` |
| R10 | Composer initial browser-only line and failure retention | `13bdbf41` |
| R11 | SDK agent test, shared packaging test, lint/types, production browser | `13bdbf41`, `71c03747`, `a5762fae`, `8fc41094` |

## Development time

One feature entry, on #349: development 55m (context/contracts 10m,
fields/publishing 20m, verification/review 25m), estimated human review 150m,
go-live 0m (routine release operations shared with the release), total 205m.
Review estimate uses approximately 1,734 application changed lines at 15/min
and 993 test/doc changed lines at 30/min, plus ownership review; conservatively
rounded down. No separate entry is added for the inline review.
