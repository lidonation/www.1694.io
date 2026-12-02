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
