# Owner-only note hard delete (#341)

## Contract

`DELETE /notes/:id` accepts exactly one positive int4 note id, from a cookie
session. Callers must first ask the owner to confirm permanent deletion of the
note, its responses/replies, reactions, files and notifications; Cancel sends no
request. Success is `204` with no body. Anonymous, invalid/revoked sessions,
non-owners and missing/deleted notes all receive `404` with
`{statusCode:404,error:"Not Found",message:"This note is not available.",delegationCheckFailed:false}`.
A repeat delete receives that same 404. Request bodies/queries never confer
ownership. Existing GET/create/update/visibility routes never invoke deletion.

Ownership and lock order follow #340: re-read the session's signature claim,
lock the live profile, take its transaction advisory lock, then lock the note.
The note belongs to the claimed profile, not necessarily its original author.
Explicit child deletes and the note delete commit in one PostgreSQL transaction.
Bytea uploads are removed in that transaction; RustFS migration remains #343.
Publish retry receipts remain, so retrying an old create cannot resurrect a note.
No rationale or external data is touched.

New note notifications carry a nullable indexed `sourceNoteId` foreign key.
Publication, response, reply and reaction producers populate it from server-side
parents, never caller-provided roots. Inserts/updates of note children share-lock
the root note, so the delete waits for existing writes and later writes fail
rather than leave orphan rows. Response, reply and reaction requests under a
removed note get the same unavailable 404 as the note itself. Linked historical notifications are
backfilled only where the existing URL identifies exactly one note. Historical
reply/comment-reaction notifications without a note reference cannot be safely
attributed: this is an acceptance/rollout blocker, not permission to delete
unrelated notifications. Shared profile-upload references are retained if another
note uses them; note-owned uploads are removed. A staged upload used by more than
one note is therefore an explicit exception to physical removal; this ambiguous
legacy sharing model needs acceptance alongside the historical-notification
policy. #343 can assign uploads uniquely when it replaces storage. A future storage migration must
preserve transactional removal from serving and separately handle object cleanup.

## Requirements

- R1: owner-only single DELETE, safe repeated deletes, uniform unavailable answer.
- R2: explicit recursive removal of responses, reactions, attachments and bytes;
  unrelated notes/data survive; retry receipts cannot resurrect notes.
- R3: all mutations roll back together on any failure.
- R4: GET/create/edit/visibility and Cancel (no request) do not delete.
- R5: single-note reads after deletion are unavailable to every identity.
- R6: linked notifications removed atomically; other notes' notifications survive;
  all new producers record provenance, historical ambiguity remains explicit.
- R7: concurrent child/notification creation cannot leave orphan note data.

## Verification boundaries

The new deletion integration suite uses a disposable PostgreSQL schema, real
Nest HTTP/JWT cookies and the actual attachment-serving controller. Request
validation also has database-independent tests. The writer suite checks that
first publication records `sourceNoteId`. Producers for comments/replies and
both reaction kinds are exercised against the real notification writer.

The full backend suite currently has two existing CIP-30 claim-proof failures;
both reproduce on the unchanged target. Existing profile-notes single-note e2e
also returns 500 on the unchanged target. Full-app e2e needs configured runtime
services and times out during initialization; the pre-existing claim e2e suite
contains no tests. These are not disabled or patched by this change. Frontend
and queue packages are unchanged. No real wallet, remote service, storage object,
on-chain transaction or deployment was used. Remote CI is not checked.

Before rollout: resolve the historical-data exceptions, get the backend baseline
green, apply the migration before starting this backend version, deploy through
the normal authorized release process and smoke-test an owner DELETE, denied
foreign/anonymous requests, post-delete reads and attachments. Do not run the
migration against live data merely to review this MR. The dialog remains #352;
no DELETE must be sent until the user explicitly confirms.
