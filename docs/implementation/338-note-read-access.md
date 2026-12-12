# Session-derived note reads (#338)

Target: `release/2.0.0`. This corrects the global feed and single-note read routes.
No migration, new environment setting, production change or footer/UI redesign.

## Contract

- Both `GET /notes/all` and `GET /notes/:id/single` use `OptionalJwtAuthGuard`.
  Only `req.user.stakeKey`, resolved by `JwtStrategy`, supplies reader identity.
  Missing, expired, forged and revoked cookies become anonymous reads. Query/body
  identities, including nested/bracket `stakeKeys`, are ignored.
- `note-visibility.ts` owns the audience matrix. `resolveNoteReader` re-reads
  claimed profiles through the session stake key and `Signature.drepId` joined
  to a non-deleted `drep`, with nonempty claimed DRep and controller IDs. A
  matching `Signature.voterId` alone is never a claim. This is the database
  association used by `checkDRepClaimStatus` and `getClaimedProfiles` behind the
  ownership band. The controller ID may differ from the claimed profile ID.
- Notes request current delegation through `BlockfrostService.getStakeAddressInfo`
  and its existing fallback/budget, on each signed-in request. No permission
  cache and no caller-provided key are used. An absent/malformed `drep_id`, failed
  provider or failed claim lookup withholds **all restricted notes**, even for
  an otherwise known owner, and sets `delegationCheckFailed: true`. A provider
  `drep_id: null`, or a provider 404 for an unregistered reward account, is a
  successful nondelegation check, not an outage.
- Session claims grant the owner's notes; delegation grants only the delegated
  profile's notes. Matching the controller's voter ID must not grant notes from
  other profiles it controls. Indexed DRep aliases reuse `drepIdAliasKey`.
- The existing `resolveNoteVisibility` timeline interface reuses the same matrix
  and reader resolver, retaining its indexed delegation source. A failed claim
  or profile lookup there falls back to public notes rather than failing the
  timeline request. No controller,
  request, response or timeline SQL is changed for `/dreps/:voterId/activity`.
  Its fixture now includes an actual claimed-profile row instead of an orphan
  signature. There is no claim of improving the timeline's index freshness here.

## Feed

The response is `{ notes, total, delegationCheckFailed }`. Each note preserves
its existing `note_*` raw fields and readable reaction/comment trees, and adds
only a safe `author: { drepId, voterId }`. `voterId` here identifies the claimed
DRep profile, not its controller; null is allowed for missing legacy metadata.
Signature/key/session objects are never serialized. The existing frontend request
adapter unwraps `notes` and stops sending stake keys so the old page keeps working.

All DReps contribute. Visibility is applied before the total and before paging.
The total does not change with the cursor and never counts unreadable notes.
Pages contain at most ten notes, newest publication date first, with descending
ID as the tie-breaker. `currentNoteCursor` identifies the boundary note;
`before` (or an omitted direction) fetches strictly older notes. `after` fetches
strictly newer notes, taking the nearest ten and returning them newest first.
The cursor note must itself be readable. Private, deleted and missing cursor IDs
return the same empty page with the readable total. Unsupported directions and
invalid numeric cursors return validation errors. Concurrent insertions may
appear on newer-page requests; deletions remove records and can invalidate a
cursor. Clients may reload the first page when a boundary disappears.

The full summary DTO, display metadata, explicit end flags, page-number restore
and bounded reaction/response summaries remain #407. This change does not claim
that legacy thread hydration meets #407's future performance contract.

## Single note

- Readable: existing note fields and readable child trees, safe `author`, and
  `delegationCheckFailed`.
- Denied delegators-only: HTTP 200 with exactly
  `{ status: "for_delegators", author, delegationCheckFailed }`. No note ID,
  title, content, tags, reactions or comments. This limited existence disclosure
  is the accepted direct-link design.
- Only-you for another reader, deleted, unknown or unknown visibility: HTTP 404
  with the identical `{ statusCode: 404, error: "Not Found", message:
  "This note is not available.", delegationCheckFailed }` for that reader.
  An outage flag is present even on unavailable responses, without revealing
  whether a private note exists. Content authorization is reapplied on its
  final SQL read in case visibility changes after the metadata query.
- Both routes, including their unavailable results, set
  `Cache-Control: private, no-store` and `Vary: Cookie`.

## Requirements and evidence

| ID | Requirement | Evidence |
| --- | --- | --- |
| R1 | Optional signed session only; forged identities never widen reads | `note.validation.spec.ts`, `test/note-access.e2e-spec.ts` |
| R2 | One reusable matrix; current delegation and claimed ownership | `note-access.spec.ts`, `test/note-access.e2e-spec.ts`, `test/drep-timeline.e2e-spec.ts` |
| R3 | Global scope, author, ten-note pages, readable total, both cursor directions | `test/note-access.e2e-spec.ts` |
| R4 | Readable/author-only/unavailable detail; private/deleted/unknown parity | `note.service.spec.ts`, `test/note-access.e2e-spec.ts` |
| R5 | Failed checks are explicit and fail closed; no title/child/cache leakage | `note.service.spec.ts`, `test/note-access.e2e-spec.ts` |
| R6 | Existing frontend adapter and timeline contract stay compatible | `getNotes.spec.ts`, `test/drep-timeline.e2e-spec.ts` |

Paths above are under `backend/src/note` unless prefixed with `test/`; the client
spec is `frontend/src/services/requests/getNotes.spec.ts`.

## Guidance and scope

Consulted the ticket and related ownership/timeline/global-notes work, root
`AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, READMEs, CI, specs 04/05/08, existing
session/ownership/repository patterns and #321's implementation contract. The
`.claude/docs/project-constitution.md` and `.claude/docs/specs` paths named by
`CLAUDE.md` do not exist in this checkout; tracked `docs/specs` is the applicable
source. No adjacent applicable `.spec` or external plan was found.

Notes creation/editing, profile-list figures, reactions/responses endpoints,
attachments and global UI stay their own tickets (#339-#343, #407). This change
protects the two requested routes; it is not a claim that those other endpoints
are already secured. Default decisions were offered in the question window;
none were overridden. No issue-closing keyword is used.

## Verification and rollout

Use a disposable PostgreSQL URL in `METRICS_TEST_DATABASE_URL` for all backend
unit/SQL tests. The notes, activity and timeline HTTP integration suites require
`NOTES_TEST_DATABASE_URL`, `ACTIVITY_TEST_DATABASE_URL` and
`TIMELINE_TEST_DATABASE_URL`; each isolates its data in temporary tables.

The complete backend e2e command also discovers the pre-existing, fully
commented `drep-claim.e2e-spec.ts` (no suite) and `app.e2e-spec.ts`, whose full
application startup requires configured DB/Redis/runtime services. These are
reported separately, not weakened or skipped by a configuration change.

Human-controlled release deployment remains the existing `app-preview` job,
then `production` on `main` when enabled. No jobs were manually triggered and
remote CI was not checked. After deployment, verify real owner/nonowner and
current/removed delegator wallets, provider failure messaging and cookie/cache
headers. Not deployed by this work. Time tracking: not logged, bug fix.
