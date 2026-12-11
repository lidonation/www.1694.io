# Session-bound note writes (#340)

Source: issue #340, spec 08 sections 7/14/15, release stack S10. Target release/2.0.0.

## Requirements

- R1: Re-read the authenticated signature's live DRep claim; create derives DRep and author, update checks the stored DRep. Never copy identity fields from input.
- R2: Route-local Zod validation: title 3..255, content 10..50000 (413 above), sharing enum, short string tags, HTTPS links; distinct create/update contracts.
- R3: Replace global title uniqueness with (drepId,title), report title conflicts.
- R4: Required idempotencyKey on create, scoped to DRep; replay returns the original note. Serialize concurrent creates.
- R5: Required version on update; lock the note and reject stale/deleted writes with 409/current version.
- R6: Separate editedAt from updatedAt (responses continue to update activity only).
- R7: First non-private publication atomically creates delegator notifications once, including private-to-public transitions; later edits never notify again.
- R8: Only explicitly editable fields persist; referenced attachments must already belong to this DRep's profile or notes. No reparenting of another owner's uploads.

## Contracts and decisions

Create: title, content, tag?, visibility, links? ({text,url}), attachments? (attachment IDs), idempotencyKey (8..128 characters).
Update: same editable fields, all optional, plus required positive integer version. Unknown fields stripped, including legacy drep/stake_addr/author/id; note_tag is not an alias.

Existing signature claim semantics: nonempty voterId and drep_bech32, linked live drep. Resolve by session signature ID and stakeKey under a row lock; never choose a body-specified profile. Missing claim is 403; missing linked profile is 404.

Conservative safeguard defaults: <=20 tags, <=64 characters after whitespace normalization, commas refused because legacy tags use a simple-array column; <=20 links with text <=255 and URL <=2048; <=20 attachment references. Tags de-duplicate ignoring case, preserving first normalized spelling. Upload transport, permission-aware delivery and upload ownership of unattached files belong to #343; unattached legacy uploads without ownership proof are refused, not adopted.

A permanent per-DRep retry receipt (note_publish_request) survives both soft deletion and the hard deletion required by #341. It stores only the profile ID, random key and note ID, with no cascading note foreign key. A replay of a deleted note returns a conflict rather than creating a replacement. Publication marker backfills public legacy notes; private legacy notes have no proof of past publication and are treated as unpublished. Historical edited dates are unknown and stay null.

Form redesigns remain #349/#351; this change updates only existing payload contracts and reader edited-date display. No global validation changes, merge, deployment or CI monitoring.

## Guidance consulted

Root README, CONTRIBUTING, AGENTS, CLAUDE; stack decisions 07; backend-request-validation; spec 08; existing claim writer, JWT strategy, note read policies, notification writer, migration and SQL test patterns. The referenced .claude constitution/spec tree and .spec are absent from this checkout. GitNexus index differs from current checkout (mentions note-update.contract absent here), so local source review is authoritative.


## Verification and release notes

The retained tests are `backend/src/note/note-write.spec.ts`, `note.validation.spec.ts`, `note-writer.sql.spec.ts`, and the frontend note form / edited date tests. The SQL suite uses an isolated PostgreSQL schema, real Nest routes and JWT cookies. Set `NOTES_WRITE_TEST_DATABASE_URL` to an isolated database to run it; without that opt-in it is skipped, matching the repository's SQL-test convention. No remote service or wallet is needed.

The migration is append-only. It backfills the first-publication marker for existing public notes, leaves unknown historical edited dates null, and stores retry receipts independently of note rows so #341 hard deletion cannot resurrect a retried publication. A downgrade fails safely while different DReps share a title: reconcile those titles before reverting the migration. Normal release deployment runs migrations before serving the new code; do not deploy the code without this migration.

Existing file uploads and permission-aware download transport remain #343, and the complete editor designs remain #349/#351. The legacy reader's small English Edited label follows its existing English labels; full Notes localization is #354. New links and attachment references are returned in the single-note API for those readers; upload bytes are not accepted in note JSON.

Full package format/lint/type/build and unit/SQL suites pass locally. The broader backend integration attempt passes 81 tests but cannot boot its whole-app test without the compose web_db/Redis services; the existing commented-out drep-claim e2e file has no runnable tests. These are verification limits, not passing whole-stack acceptance. Live Preview/real-wallet acceptance remains #355. No deployment, remote CI trigger or remote CI monitoring is performed.

Inline review fixed PostgreSQL UPDATE-returning tuple handling, normalized returned tags, removed obsolete service injections, shared the existing notification template, and added the hard-delete retry receipt. GitNexus impact was low for handlers and medium for the Note entity; its remote index cannot inspect this isolated checkout, so detect_changes was unavailable and the local full diff was reviewed directly.
