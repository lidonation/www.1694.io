# #348: note reactions and responses

Contract locked against release/2.0.0 `577ebf7a` on 2 December 2026.
Target: release/2.0.0. No merge/deployment. UI SDK beta.10, tokens, English messages.

## Requirements

- R1 Four ordered accessible wrapping reaction toggles; optimistic rollback and announced errors.
- R2 Anonymous sign-in resumes the exact reaction once; session/identity changes discard stale work.
- R3 Only-you notes make no interaction requests and show no controls.
- R4 Paged Responses h2 counts descendants; one-level replies and accurate remaining count.
- R5 Server-proven claimed profile/Author identity, shortened stake, DRep/Author/You badges and date.
- R6 Composer has exact Markdown/privacy descriptions, empty/pending/send/retry/413 states and no UI length limit.
- R7 Preview/Edit uses the same #344 renderer and per-text upload receipts; nested lists, h4–h6, secure images/links and literal HTML.
- R8 A draft survives failures/session expiry and never migrates to another wallet.
- R9 Own-only removal, plain-text quote, Cancel first focus, focus containment/return, descendant removal and failure recovery.
- R10 Session-authorized request bodies contain no voter/stake/root hints; independent response/reaction load recovery leaves note intact.
- R11 Local unit, integration, browser, static/build checks and whole-diff review; manual/live acceptance separately recorded.

## Shared contracts and slices

1. `noteInteractions.contract.ts` fixes frontend page/source shapes; backend `ResponseSource` remains compatible.
2. Add optional `identity` to authenticated/anonymous response pages: `isAuthor` and one completed undeleted claimed profile (`id`, `voterId`). Never infer a claim from a caller's hints. Name resolved through existing validated public DRep API; stake address remains fallback.
3. GET comments/:id/note uses existing offset/root limit paging; total includes replies. GET reactions/:id/note returns rows. POST comments/:id/:entity/add sends `{comment}` only; removal `{id}`; reaction mutation `{parentId,parentEntity,type}` only.
4. Extend session intent with note id, target entity and reaction kind; consume only after authorized note and reactions load. Cancel/navigation clears the central intent.
5. Build NoteReactions, ResponseComposer, NoteResponses and removal dialog, integrated only on readable standalone note pages. Legacy profile cards are not redesigned here.
6. Tests first, local full suites/builds and inline lido-pr review before final push.

## Boundaries

Image uploading/paste/drop is #365, not implemented here. Composer accepts caller-provided pending upload receipts and reserves an action slot; without receipts it renders no image. Existing responses use only their own API receipts. No new upload trust checks.
#353 owns wide two-column conversation layout; this slice keeps the existing note-page grid. #354 owns translated/community-reviewed copy; #355 owns live Preview/wallet/assistive-technology acceptance. No claim that these are locally verifiable.

## Context consulted

Issue #348 and notes/relationships; linked #242/#245/#278/#342/#343/#344/#347/#353/#354/#355/#365/#367/#391/#406/#411; current spec 08 and stack spec 07; root AGENTS/CLAUDE, frontend README, CONTRIBUTING, CI, existing note reading, session intent/draft, Markdown and UI SDK contracts. `.claude/docs` and `.spec` are absent in this checkout; current docs/specs and issue decisions apply. GitNexus connector lacked newly merged symbols, so release was indexed locally before impact checks. Broad shared reader changes avoided: enrich only interaction endpoint pages.

## Verification and release gate

- Unit/component coverage: `frontend/src/tests/components/NoteResponses.test.tsx`, `UserMarkdown.test.tsx`, `frontend/src/tests/services/noteInteractions.test.ts`.
- Author proof: `backend/src/interactions/response-identity.spec.ts` and the PostgreSQL identity case in `interactions.sql.spec.ts`.
- Browser: `cd frontend && pnpm test:responses-browser`; the production-excluded `page.dev.tsx` fixture uses the real AuthProvider and Notes components with a local synthetic session. Cypress stubs requests; it does not prove a real wallet, RustFS or Preview deployment. It executes Preview/Edit, 500/413/retry, exact request bodies, reaction rollback, Cancel-first focus/Tab containment/return and removal. Reflow checks and screenshots cover 375/768/1280/1536 px in light/dark.
- Penpot file 567e025f-9099-812e-8008-f346ae1e37b3 read at revision 3089 on 2 December 2026. Inspected signed-in, Preview and removal board objects/text/tokens. Compared browser light-phone/dark-desktop renders to the existing note-page structure. No claim of complete source-render parity or independent design review.
- Shared renderer image output now sends credentials to the reader-authorized API stream. Upload receipts and allow-list decisions remain #344's, not a second renderer here.
- `/lido-pr-fix` review: removal now posts to each response's own stored parent (`comments/<parentId>/<parentEntity>/remove`), because the server rejects a reply removed through the note route; `interactions.sql.spec.ts` pins that contract. Local removal also hides a removed reply's legacy descendants, Retry after a failed reload reloads page one instead of appending a stale next page, and a failed public-name lookup is retried rather than cached.
- Review regression tests prevent a delayed More request from overwriting post-send reloads and deduplicate each claimed writer's public name lookup for the lifetime of the conversation.
- Node 24.22.1 passes all 1,232 backend PostgreSQL/unit tests. On the required Node 26.13.1 runtime, 1,230 pass and two existing claim-proof/claim-service tests fail identically on untouched release `577ebf7a`; these add an acceptance blocker. Queue passes all 265 tests on both runtimes. Frontend passes all 2,749 tests on both runtimes. A standalone full backend e2e run passes five fixture suites, but the existing commented-out `drep-claim.e2e-spec.ts` has no tests and whole-AppModule `app.e2e-spec.ts` times out during initialization. Both fail identically on untouched release `577ebf7a`; no test was disabled, removed or weakened. These remain blockers to Ready. Do not deploy this MR as accepted work.
- Frontend production build exits successfully on Node 24.22.1. On Node 26.13.1 it prints the completed route summary and creates BUILD_ID, but the pnpm lifecycle fails to return before the command deadline; pinned-runtime build exit is not verified. Owned remaining build processes were stopped. Backend and queue typecheck/build exit successfully.
- Remote CI is not checked. Human-controlled jobs `app-preview`, `production` and optional/allow-failure `weblate_screenshots` remain untouched. No new environment variable or migration for #348.
