# Budget comment upload provenance

Target: `release/2.0.0`. Draft implementation; **not enabled and not release acceptance**.
The backend specification is [#475](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/475).
UI/control/renderer ownership remains #344, #365 and #388. Preview acceptance stays #390.
The `.claude/docs` constitution/spec referenced by CLAUDE.md is absent on this target;
this work uses the ticket and the current upload/budget runbooks, not invented guidance.

## Contract

`POST /actions-proposals/:id/comments/images` takes one `attachment` multipart file
and the real site cookie. No identity, source, purpose or external receipt field is
accepted. An unclaimed signed-in holder may upload. BudgetInteractionService reuses
#474's session/GovTool binding, cycle and fenced local-poll checks before storage.
The fence is held until the upload transaction completes. The uploader is always the
session stake key. Closed/unknown authority refuses without an object or upload row.

The distinct `budget-comment` kind stores `budgetSource` (the server's PDF_BASE_URL)
and `intendedProposalId`. Source changes are provenance changes, not aliases; never
rewrite existing source values to reuse a receipt against a different upstream.
`budgetPublicationId` is a UUID foreign key, separate from local numeric note/response
IDs and the external comment ID. The publication's unique `(source, external_id)`
prevents collisions and re-ties across proposals or authors.

Uploads use #343's exact content sniffing, private RustFS client, random UUID/API
address, byte limit, object deletion outbox and cleanup. Only PNG/JPG/GIF/WebP are
accepted here. The same uploader advisory lock, `upload_event` and aggregate pending
attachment bytes enforce 20/hour and 100,000,000 bytes across all purposes. No second
store, quota or allowance. Pending reads are uploader-only. Bound budget images
stream publicly through the existing API; there is no object-store URL or image fetch.
Restricted notes and local response deletion/access keep their original behaviour.

Publication validates the authenticated upstream response's ID, exact proposal,
parent and unchanged Markdown before recording a receipt. A reply's parent is first
read from the configured upstream and checked against the proposal. Invalid/malformed
success is ambiguous, not permission to accept a client ID. Only referenced, unexpired,
still-pending uploads of the same kind/source/proposal/uploader bind. Wrong references
remain source text and cannot transfer ownership, gain a receipt or extend expiry.

Every budget comment list and publication response includes `attributes.uploads`
(full API receipts) and `attributes.tiedUploadIds` (local numeric IDs), including empty
lists for upstream-only comments. One SQL query joins a page by source/proposal/external
ID; exact Markdown SHA-256 and parent must still match. Upstream-supplied receipt fields
are replaced. Source Markdown is not rewritten or rendered; the existing 50,000-source
ceiling remains. #344 must render only this text's returned IDs/receipts through its
one renderer. The backend does not proxy third-party images or return rendered HTML.

## Publication and recovery

There are two independent durable records. Neither stores credentials or comment text:

- `budget_comment_attempt` commits a fingerprint (source, proposal, parent, session
  stake, SHA-256) **before** the remote POST. A competing or uncertain identical retry
  refuses with 503. Poll-registry replacement does not clear this separate fence.
  A definitive upstream 400/401/403/404 removes it, because no write was applied.
  So does a local poll-mutation guard refusal before the POST. An unconfigured
  `PDF_BASE_URL` refuses before any attempt is recorded.
- `budget_comment_publication` commits a **verified returned** receipt and referenced
  UUIDs independently, before the enclosing local binding/registry transaction commits.
  The minute worker replays only these verified receipts, under SQL row locks. It
  never POSTs upstream or accepts an ID from a browser. Binding is one-time and checks
  the same source/proposal/uploader and 24-hour limit on every recovery.

A successful identical retry reads the previously verified upstream ID and checks its
current proposal/parent/source text before returning it; it does not POST again.
Conservative decision: intentionally repeating identical Markdown on the same proposal
and parent from the same stake returns the original publication. An explicit distinct
operation-key contract would need separate review before allowing intentional duplicates.

If the remote write may have succeeded but no verified receipt committed (timeout,
process exit, invalid success, lost database acknowledgement), the attempt remains.
Do not clear it or #474's intent to make a retry work. An authoritative reconciliation
must identify the actual upstream result and prove its author, proposal, parent and
exact source before using the server-side verifier/receipt path. If it proves no POST
was applied, it may release that exact attempt. There is deliberately no public recovery
endpoint, operator trust flag, guessed-ID binding or automatic blind duplicate publishing.
The missing production synchronization source in #474 must own this proof. Until that
source exists, unresolved ambiguous attempts are a release blocker, not solved by SQL.
A verified upload receipt recovery does not itself clear the poll-registry intent.

Untied files expire at 24 hours, including wrong/copied references and unresolved
attempts. A recovery after that deadline does not resurrect or tie them. Only the
intended publication's one-time tie preserves an object. Attempts and verified receipt
fingerprints persist for duplicate prevention/provenance; do not prune them as file
cleanup or reuse a deleted external ID. No withdrawal/comment-content archive is added.

## Migration and rollback

Apply `1796320000000-BudgetCommentUploads` after the existing guarded-upload migration
with the normal reviewed backend migration process. Full-app tests apply the entire
migration chain to a disposable database. Do not edit an earlier migration.

Stop new budget upload/publication requests before rolling application code back.
`down()` refuses while budget files, unresolved publication receipts or ambiguous
attempts exist. Reconcile upstream first. Remove files through the guarded lifecycle
and drain object deletion; back up provenance before any approved rollback. Do not drop
pending receipts/attempts to bypass refusal. The migration restores the previous kind
constraint only after the new purpose has no files. The older #343 rollback still
requires its own verified database-byte backup.

## Enablement and acceptance

`BUDGET_UPLOAD_RELEASE` has **no production provider**. It is not an environment switch.
Only deterministic tests pass it explicitly. Therefore the upload purpose refuses 503
even if future cycle/poll providers become available. #474's missing registry/cycle/final
providers still fail closed independently. There is no deployment authorization here.

Before reviewing a provider change to enable the purpose, record the exact build,
Preview environment, real session, private RustFS endpoint/bucket configuration (not
secret values), anonymous storage denial, API-only stream checks, actual boundary and
mixed-purpose quotas, pending/bound access, cleanup and interruption recovery. Use
#390 to record what GovTool displays and #344/#388's browser renderer/control acceptance.
Local object-store fixtures and injected authorities are **not** this evidence.
Keep #343's live-store hold and #474's full-app prerequisites in force.

Manual website jobs are `app-preview`, then `production` after human QA. The optional
`weblate_screenshots` job is unrelated. None may run from this implementation workflow.
Remote CI is not checked. No external contact, Preview or production deployment occurred.

## Local verification

Run backend format checks, lint, typecheck, production build and all Vitest tests with
six workers. Set every SQL fixture's `*_TEST_DATABASE_URL` / `QUOTA_TEST_DB_URL` to a
**disposable local** PostgreSQL database. The retained upload SQL suite includes the
new migration, HTTP cookie/policy checks, same-purpose provenance, cross-purpose and
cross-uploader/proposal isolation, competing attempts, rollback recovery, exact byte
boundary, quota concurrency and 23/24-hour cleanup. Existing content-sniffing and private
S3 transport suites remain. The full e2e suite uses four workers, local Redis, a separate
fully migrated application database, a generated test-only session encryption key and
an HTTPS `.invalid` PDF_BASE_URL. No live credentials are needed or used.
