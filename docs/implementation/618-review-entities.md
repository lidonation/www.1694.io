# Reviewer Entities look-up (#618)

Implemented for review, not deployed. Sources: [work item 618](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/618), [spec 18](../specs/ui-ux/18-review.md) sections 6, 8 and 10, and Penpot's **1694.io — 32 Review (optimized)**, revision 98. Built on the existing #615 review shell and #616/#617 APIs, without changing their authorization, Record or outbox writers.

## Routes and contracts

- `/review/entities`: submitted name search, 24-row pages, Entity / Kind / Managers / Links in force / Waiting. Reuses SearchField, QueueTable and Pages; tables become cards below 1024 px. Loading, no matches, failure with retry, and off-list not-found states are separate.
- `/review/entities/<slug>`: wallet links in force, Ended, managers, governance actions tied, and Untied. The dispute's existing link now opens the real detail page. Dates use the review area's UTC English formatter; reused public wallet rows receive the English catalog even under another locale.
- Reads: `GET /entity-review/entities?q=…&page=…&pageSize=24` and `GET /entity-review/entities/<slug>`. Responses are parsed with Zod before rendering, including relationship handles. Every request is credentialed, no-store, bounded by 15 seconds, refuses redirects, and is cancellable.
- Decisions: `POST /entity-review/entities/<entityId>/wallet-links/<id>/revoke`, `…/managers/<claimId>/remove`, and `…/actions/<encoded txHash#index>/untie`. Only `{reason}` is sent, trimmed. Wallet revocation accepts at most 1,000 characters; removal and untie accept at most 5,000, matching their APIs. Empty reasons and forbidden control characters send nothing.
- Dialogs reuse Modal and ReasonField, focus the title, contain keyboard focus, close with Escape or Keep, and return focus. Submission is locked against duplicate clicks. A failed save keeps the reason and leaves the page unchanged. A successful decision invalidates reviewer lists/counts/detail and entity-related client caches, then announces success and reads authoritative state again.
- What this writes mirrors the canonical Record templates and the boards’ manager notice copy before confirmation. Removing a manager never names them in the public Record, nor puts their reason there; the dialog explicitly distinguishes that private notice. Only removing the last manager warns about Not claimed, retained links and re-claiming.
- Untie explains the persistent override and that an existing wallet link stays. Ended and Untied preserve the server's date and reason. No client-side optimistic deletion or fabricated audit record.

## Decisions and limits

- English only. No new translated review strings, backend schema, migrations, deployment settings or notification writers.
- Spec 18 decisions 14 (untying an action) and 15 (the last manager) are approved in the spec's decision table (commit `534a9173`); the screens follow the current board and spec copy.
- The merge affordance is intentionally absent until #622 lands.
- The project references `.claude/docs/project-constitution.md` and `.claude/docs/specs`, but neither exists in this checkout; current `docs/specs/ui-ux` and applicable root guidance were used instead.
- GitNexus connector has a separate `/data` repository and cannot read this sandbox worktree; impact calls did not resolve the current review symbols and detect_changes rejected the worktree. Manual route/caller and full-diff review supplements this unavailable check; no graph-safe claim.
- Real allow-listed Preview sessions, public-profile disappearance against a running API, delivered outbox email, VoiceOver/NVDA, Safari and Firefox remain separate acceptance checks (#524). Local browser tests use stubbed API responses and do not establish those outcomes.

The notice previews follow the boards where their wording differs from the current outbox templates (revocation uses “on” before the displayed English date; the removal board adds the dispute sentence). Actual email templates and ISO-date substitution remain the backend’s existing behavior; email parity is not claimed.

## Local verification

Checked with Node 26.13.1 and an independent `pnpm install --frozen-lockfile` (do not run pnpm scripts through another worktree's node_modules symlink: pnpm can automatically reinstall before a script).

- Production build, full frontend lint (0 errors, 71 existing warnings), full formatting and the standalone frontend/Cypress typecheck passed.
- The 16 new service, copy and component tests pass. The list test waits for both the permission read and the page read; it does not assert a one-second performance budget.
- Production Cypress: 7/7 pass, including search/open/revoke recovery, both denied routes, four 375/1280 light/dark variants, title focus, native Space activation, Tab containment, Escape/Keep, focus return and serious/critical axe checks. The runner omits native button activation for Enter; Space is the existing repository's supported native-keyboard test path. API answers are synthetic.
- Full frontend run: 492 files / 4,787 tests, with 472 files and 4,760 tests passing, 20 files / 27 tests failing. A two-worker rerun of those files still encountered resource-sensitive timeouts. No timeout or assertion was removed from the existing suite.
- Three deterministic failing suites were also run on an untouched worktree at release commit `69357b87`: `bareRoutes.test.ts`, `messages.test.tsx`, `shellOwnership.test.ts`. They reproduce 8 failures (102 passes): the Voting Center sign-in page is missing from route/shell inventories, mounts its own shell, and 24 new English keys are absent in the other five catalogs. These upstream failures are not repaired in this UI ticket. The MR remains Draft rather than claiming the whole package is green.

Remote CI was not checked or manually triggered. Real Preview/public-profile/email acceptance and full Penpot rendered-pixel parity are not claimed.
