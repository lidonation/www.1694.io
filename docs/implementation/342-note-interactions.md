# #342 — guarded note interactions

Started 2026-12-01T19:01:28Z. Base/target: `release/2.0.0`. Refreshed and rebased from 18d364e3 onto 1c98cfff before first push.

## Contract

- R1: signed-in writes use only `req.user.stakeKey`; legacy body identity/root keys are stripped.
- R2: resolve a response's note by walking stored parents; all reads/writes re-use #338's live audience decision. Missing/hidden is 404. Only-you notes have no interactions.
- R3: remove by response id and author; delete its descendants and their reactions atomically.
- R4: new replies join their top-level ancestor; legacy descendants flatten on read without rewriting.
- R5: GET `/comments/:parentId/:parentEntity?offset=0&limit=10` returns `{comments,total,nextOffset}`; limit 1–50, offset top-level responses. Embedded legacy note reads retain complete arrays (flattened, no silent ten-root truncation); the dedicated comments endpoint supplies paging for #348. Descendants count toward total.
- R6: four independent reaction kinds; repeat add/remove succeeds without duplicate rows/notifications.
- R7: preserve nonblank Markdown verbatim, allow 50,000 UTF-16 code units; 50,001 is 413, no fetch/render. Body limit 256 KiB for comments/reactions only; unrelated routes keep 50 MiB.
- R8: rolling 60-second quotas by session stake key: 10 response adds and 60 reaction mutations; shared across workers, rejected writes store nothing.
- R9: notifications contain writer identity, not text, and require recipient's current note access.
- R10: uploads require uploader/note/untied proof, one-time tie, ids returned and removal with response. Implemented on the #343 model after merging release/2.0.0: `addComment` calls `bindResponseUploads` inside the write transaction (session writer, `kind='response'`, same `intendedNoteId`, untied, under 24 hours) and returns `attachments` ids plus `uploads` receipts; pages hydrate both with `uploadReceiptsByText`. Removing a response deletes its comments, and #343's `response_upload_delete` trigger removes tied uploads and queues their RustFS objects. No image is fetched.

Removal: POST `/comments/:parentId/:parentEntity/remove` takes `{id}`; parent must identify the stored parent or its flattened top-level parent. Other body keys are stripped. The exported removal helper now sends only the response id; it has no current component caller. Response UI migration is #348. Existing add callers can keep sending ignored voter/root keys.

## Sources and decisions

Read ticket #342 and all its notes; linked tickets #242/#338/#348/#355/#391/#393/#397/#400 and their discussions; #343/#344/#365 contracts. Consulted root README, AGENTS, CLAUDE, CONTRIBUTING, backend README, stack decisions 07, backend validation spec, Notes spec 08, current controllers/repositories/entities, SQL/HTTP tests and CI. Historical findings are superseded by current code where applicable. `.claude/docs` and `.spec` are absent in this fresh checkout; current `docs/specs` is authoritative. Root README's GitHub clone guidance is stale; CONTRIBUTING and ticket name canonical GitLab.

Question defaults: backend contracts only, no response UI redesign. Target specified by ticket. No answer assumed after five minutes. Treat required security corrections as a fix: no time entry. One MR, no merge/deploy, no issue closing keywords or issue mutations while blocked.

Dependency analysis: controller/service classes LOW, comment repository MEDIUM (DRep/note read callers), main bootstrap UNKNOWN (runtime entrypoint, no static callers). Graph may lag current release; verified concrete callers in source. No claim that absent graph paths are safe.

## Verification record

Test-first HTTP baseline: 10 failed, 2 passed. After implementation: 15 HTTP plus 15 isolated PostgreSQL examples pass. Tests cover real cookie JWT validation, source and payload ceilings, live audience lookup, hidden/missing responses, ownership, cross-instance quotas on different notes, expiry, concurrent duplicate reactions, legacy flattening/cycles, deletion and migration up/down. The old `comment.comment` SQL was executed and fails as expected.

Full backend suite with isolated SQL variables: 1,126 pass / 2 fail before final edge-case additions; both claim-proof failures reproduce on untouched target 18d364e3. Backend e2e: 81 pass / 2 fail plus empty-suite failure; owner-only profile-copy failure also reproduces on untouched target. Whole-app smoke lacks web_db/Redis; empty drep-claim e2e is existing. No test disabled to hide these failures.

Frontend: 2,640 unit tests passed before the one additional passing removal-helper test; format/lint/application and Cypress types pass. Production build reached static generation but exceeded the foreground command deadline; owned leftover build processes were stopped. Not a successful build. Queue: 198 pass / 25 existing opt-in SQL tests skipped; format/lint/types/build pass. Queue whole-app e2e lacks web_db/Redis. New interaction source builds and type-checks; lint exits zero with existing warning debt.

R10 is covered at the API by `interactions.sql.spec.ts` (own/foreign/other-note uploads, page receipts, object-delete outbox) and the ported #343 route test. Live RustFS/Preview verification is not done. Renderer work remains #344, response/upload controls #348/#365.

Integration with #341/#343 (review fix): notifications keep their pre-#342 titles and links, are written in the same transaction with `sourceNoteId` so owner note deletion removes them, and hidden/missing/removed targets share #341's unavailable 404 body.

Manual jobs remain untouched: app-preview, production and weblate_screenshots (allow_failure). The indexer jobs are pipeline-triggered, not manual, and are unrelated. Only app-preview and a migration/smoke check are relevant once this implementation and #343 are accepted; do not deploy this partial MR. Remote CI is not checked. Development/review/go-live billed: 0m/0m/0m. Not logged: fix.

Final checks after rebasing: frontend 2,641/2,641 pass, format/lint/type checks pass. Backend 1,129 pass / the same 2 baseline claim-proof failures; 30/30 new focused HTTP/PostgreSQL checks pass. Backend type/production build/format pass; lint passes with 1,026 warnings and zero errors. Final whole-diff review uses OCR 1.13.13 for file/rule selection only, plus direct review of all tests and docs excluded by OCR. Graph compare covers note visibility/timeline call paths. No models or reviewers were delegated.

GitLab documents nonclosing cross-references; project autoclose_referenced_issues is enabled. No closing keyword or risky manual Development association is used. Retain `Refs #342`; verify related-MR read-back and the empty closing-issue set after creation. Development-panel association is unverified unless independently read back.
