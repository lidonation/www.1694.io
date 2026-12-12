# #365: images in note responses

Target `release/2.0.0`. The merged #343 upload endpoint, #348 composer, #349 file-picker pattern and #344 renderer are the contracts; no new route, storage, renderer or proposal comment box.

| ID | Acceptance |
| --- | --- |
| R1 | Signed-in response and reply boxes offer a keyboard-accessible Add an image beside Preview. Picker, file paste and drop use one path; ordinary text paste is unchanged. |
| R2 | Upload `attachment` alone to `POST /attachments/responses/:noteId` with the cookie session. Insert the API address as `![](address)`, put the caret inside the brackets and preserve existing text. |
| R3 | Announce Uploading…, block Send, and keep typing available; finishing restores the composer actions. |
| R4 | Browser size/type refusals and authoritative server refusals, including quota, are localized, announced, described by the textbox and preserve the draft. Retry reuses the failed file. |
| R5 | Preview uses only this box's in-memory receipts and the existing renderer; Send still sends Markdown alone. Deleting markup makes no extra request. |
| R6 | Use UI SDK and design tokens; use shared message copy and let a second caller choose the route and comment wording without building #388. |
| R7 | Cover keyboard, accessibility states and the Preview-to-sent flow locally. |

The upload callback takes a `File` and an abort signal and returns either a validated `UploadReceipt` or a size, type, quota or failed result. The UI does not interpret transport-specific errors or store upload receipts beyond this mounted draft. The server owns binding and expiry.

## Decisions and evidence

- Use the latest caret when the upload finishes. Insert before any active selection instead of replacing it. Keep Preview open if the writer switched to it, and don't move focus from another field.
- Use the locked #343 receipt path and the #344 renderer. Session or composer changes abort stale uploads, and successful Send clears the local receipt list. Files and receipts are not stored in browser storage. The existing saved draft stores Markdown only.
- The read-only Penpot API returned live revision 3089 and no visible snapshots. All five named boards were inspected for copy and layout. The ticket and Notes spec 08 govern exact wording; pinned revision 1736 and pixel parity were not verified. The browser checks include 375/768/1280/1536 px in both themes. Community translation and live wallet/screen-reader acceptance stay with #354 and #355.
- The shared UI uses the UI SDK picker/drop zone, #349's validation helper and the shared icon registry. The hint interpolates the same English label the button uses. A separate comment mount is tested with an injected uploader but not shipped here.

## Local verification

- `pnpm test --maxWorkers=6` (2,914 tests) and `pnpm test:icons-bundle`; use Node 26.13.1 and pnpm 12.21.0. Component tests exercise real picker events, receipt isolation, 400/413/429, retry, cancellation, draft protection, unused Markdown deletion, alt text and axe (idle, pending, refusal). Frontend format, lint, type checks and production build passed.
- `CYPRESS_BROWSER=chrome pnpm test:responses-browser`: six journeys, including image paste/drop, failure and retry, and a decoded fixture image in both Preview and the sent response. A separate local Chrome check confirmed Enter opens the native file chooser, then verified caret placement and typing alt text. These tests use stubbed responses, not a deployed API or live RustFS.
- On disposable local PostgreSQL and Redis, the guarded-upload and response interaction SQL suites passed (23 and 18 tests), the queue suite passed (279 tests), the backend HTTP e2e suite passed (94 tests), and both quota integrations passed. The full server Vitest suites ran serially to avoid shared-database catalog collisions. Package format, lint, type checks and builds passed for the backend and queue.
- Normal release jobs are human-controlled when applicable: `app-preview`, `production`; `weblate_screenshots` is optional and unrelated. Remote CI not checked. No deployment, storage migration or new secret for this ticket.

## Baseline failures outside this change

This change touches only `frontend/`. Two server tests fail on the untouched release snapshot as well: Queue's `test/app.e2e-spec.ts` expects `GET /` to return 200 but gets 404, and the backend's existing unsigned profile attachment test hits `ECONNRESET` on the local pinned toolchain. Neither test was changed, and neither covers code this ticket changes, so they do not block review. The frontend gate (tests, type checks, lint, format, icon bundle and production build) is the gate for this merge request.
