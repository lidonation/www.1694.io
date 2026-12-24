# Guarded note and response uploads

Refs [#343](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/343).

## Contract

`backend/src/attachment/upload-contract.ts` is the environment-independent shared
contract for #344 and #365. Import `uploadPath`, `isUploadAddress` and the type/size
constants rather than copying the route expression. All issued URLs are relative
**API** paths: `/attachments/files/<random-v4-uuid>`. Resolve them against the
configured API origin, not the current page. Absolute addresses must match that
exact configured origin and path; other hosts, paths, query strings and fragments
are not uploaded images. The renderer must also match the UUID against the
current text's `uploads` array and require an image media type. A legacy image
address is accepted only when its `name` matches the current text's recorded
upload and the legacy API path; do not infer a tie by scanning other texts.

- `POST /attachments/add`: cookie session required. Multipart `attachment`,
  optional `parentEntity` (`note` or `drep`) and `parentId`. `null` retains the
  pre-note editor flow. Only a current claimed-profile owner may upload. An
  existing note/profile must belong to that owner. Every new row records the
  session stake key and intended profile/note, never a body identity.
- `POST /attachments/responses/:noteId`: cookie session required, no DRep claim
  required. Same multipart file field. The reader must currently be allowed to
  read the target note. Only-me notes reject all response uploads. Body identity
  and parent fields cannot change the route's target. PNG/JPEG/GIF/WebP only.
- Both return `{ id, publicId, name, url, mediaType, sizeBytes }`. Note upload also
  accepts PDF. Bytes are detected with pinned `file-type`, not the browser MIME
  or filename. SVG, movies, HTML and unknown files are rejected. Display name is
  preserved; the storage/public identifier never comes from it.
- The inclusive file limit is **10,000,000 bytes** (decimal MB). The interceptor
  stops buffering at that cap. A 413 includes `sizeBytes`, `limitBytes` and
  `sizeIsLowerBound`. When Multer stopped the stream, the server reports a lower
  bound, not a fictional exact full-file size. The form already knows File.size
  and can display its exact size. Internally validated complete files report
  the exact size.
- Note writes still accept numeric `attachments`. Pending attachments are
  locked, verified and tied in the note-write transaction. An attachment can
  only be retained on its original note or first tied by its uploader to its
  intended profile/note. Removed entries are deleted, not reassigned.
- The existing authenticated response store derives the writer from the session,
  derives the root note from the stored parent, checks readability and binds
  only that writer's pending response uploads for that root note. Text is still
  stored even if it quotes someone else's URL, but it gains no upload tie.
  The remaining response pagination/rate-limit/UI redesign belongs to #342.
- Full note and response answers include numeric `attachments` plus a sanitized
  `uploads` list carrying database IDs, public UUIDs, names, API paths, media
  types and byte sizes. No object key, bucket, endpoint or file bytes are exposed.
- `GET /attachments/files/:uuid` and legacy `GET /attachments/:name` check the
  immutable source note, never request query/body/referrer. Pending uploads are
  uploader-only. Anonymous/non-delegator denials match unknown-file 404s.
  Cookie reads fail closed for invalid/expired/revoked sessions. Live delegation
  uses the same server resolver/matrix as notes. Every file is API-streamed;
  there is no public-storage redirect. Headers include MIME, `nosniff`, private
  `no-store`, `Vary: Cookie`, safe Content-Disposition and a sandbox CSP. PDFs
  and unrecognized legacy types download rather than render inline.
- Profile `POST /attachments/ipfs/add` and `GET /attachments/ipfs/:hash` are
  unchanged. Their existing 5 MB JPG/PNG rules are not note-upload rules.

## Quotas and lifetime

Admissions serialize by session stake key through a PostgreSQL transaction lock.
The shared `upload_event` ledger counts successful note and response admissions
within the rolling hour, even if a file is later removed. Maximum: **20/hour**.
The shared attachment metadata sums all new untied uploads for that stake key,
regardless of kind. Maximum: **100,000,000 bytes**. Both limits are inclusive;
exceeding either returns 429 with exactly:

> You have reached the upload limit. Try again later.

No object, attachment or quota event survives a refusal. A provisional object
write-intent is cleared on refusal; on process failure it expires safely. Budget
proposal upload work (#359) must use this same admission ledger and lock namespace,
not an independent counter. Its own comment upload route is not present on the
starting branch and is not invented here.

Uploads become ineligible for first binding at 24 hours. Every minute, the queue
backend's `upload-cleanup` job removes new untied files at or beyond that age and files whose source note or
response has been removed. Hard-delete triggers queue object deletion and remove
only the uploads tied to the deleted text; a quoted foreign URL never changes
that ownership. Soft-deleted parents are handled by cleanup. Object deletion is
retryable and multi-replica-safe (`FOR UPDATE SKIP LOCKED`). Runs never
overlap, and a run that could not delete a file fails its job. A write-intent outside the upload transaction
covers a process exit between object PUT and SQL commit; successful live objects
are never deleted as garbage. Failed storage writes do not consume admissions.

Legacy orphan rows are not ordinary unused uploads: their bytes and metadata
remain, they are never included in a text's tied-upload list, and they are never
served as inline images. The migration uses recorded relationships only. A
conflicting or unresolvable legacy response relationship remains unbound and
unavailable rather than adopting a guessed audience.

## Operator rollout

Do not run against a deployed service without its normal change approval.
No staging/production infrastructure or bucket policy was changed by this MR.

1. Back up PostgreSQL and verify a restore. Arrange maintenance before the SQL
   migration. It changes attachment metadata, backfills recorded relationships,
   and resets note attachment lists from those records. It does not rewrite
   note or response Markdown. Its `down()` restores the pre-migration recorded relationships and note lists
   while no new upload/object copy has occurred. After new uploads or byte removal,
   it refuses destructive rollback: use a coordinated verified database/object
   restore instead of dropping access-control columns.
2. Provision a **private RustFS bucket**, with no anonymous/public policy or
   website/CDN access. Restrict its service key to that bucket's object
   Put/Get/Delete permissions. Keep TLS for deployed endpoints. The API never
   uses public ACLs or presigned URLs; an operator must verify bucket privacy.
3. Set `RUSTFS_ENDPOINT`, `RUSTFS_BUCKET`, `RUSTFS_ACCESS_KEY_ID`,
   `RUSTFS_SECRET_ACCESS_KEY`, optional `RUSTFS_REGION` (default `us-east-1`) in
   the backend secret environment. Set `PUBLIC_API_ORIGIN` to the exact API
   origin, for example Preview's API origin with no path or trailing slash.
   No value belongs in Git. Missing storage configuration fails uploads closed
   with a generic 503, not a database-byte fallback.
4. Apply the reviewed SQL migration with the normal migration/deployment process.
   Where the note-deletion migration already ran, it pauses that note guard on
   `attachment` only for the legacy backfill, so rows whose note was removed
   no longer abort the deploy; the guard is enabled again in the same transaction.
   It prints counts for **legacy API addresses** and **rows with no recorded
   text**, including zero. Record the actual Preview counts in the MR. Local
   fixture counts are not Preview counts.
5. Run the resumable object copy from a reviewed backend checkout/runtime with
   the backend database and RustFS environment. This standalone command does
   not bootstrap the application, launch workers or run other migrations:

   ```sh
   UPLOAD_MIGRATION_ACK=backup-verified-private-bucket \
     pnpm exec ts-node -r tsconfig-paths/register scripts/migrate-upload-objects.ts
   ```

   It copies one locked legacy row at a time, then atomically records its object
   key and clears `url` only after PUT succeeds. The deterministic per-UUID key
   makes interrupted copies retryable. Concurrent executions skip locked rows;
   rerun once all have finished and confirm no legacy database-byte rows remain.
   Orphans are copied too and kept private. Until copying is complete, the API
   can serve legacy bytes under the same visibility check and old address.
6. Verify anonymous bucket requests fail. Verify public note files stream through
   the API without Location, and delegators-only/only-me files fail for all
   unauthorized readers. Publish a response image with a real session, verify
   its tie and deletion, and verify unused-file cleanup. Do not expose keys or
   private file contents in the resulting evidence.
7. Manual website pipeline jobs remain `app-preview`, then `production` after
   human QA. The optional `weblate_screenshots` manual job is unrelated. None
   was triggered by this work. Remote CI is not checked.

## Verification

Use Node 26.13.1 and pnpm 12.21.0. Start a **dedicated disposable local** PostgreSQL
instance; do not point test URLs at a deployed database.

```sh
export UPLOADS_TEST_DATABASE_URL="$DISPOSABLE_POSTGRES_URL"
export NOTES_WRITE_TEST_DATABASE_URL="$UPLOADS_TEST_DATABASE_URL"
export METRICS_TEST_DATABASE_URL="$UPLOADS_TEST_DATABASE_URL"
export TIMELINE_TEST_DATABASE_URL="$UPLOADS_TEST_DATABASE_URL"
export NOTES_TEST_DATABASE_URL="$UPLOADS_TEST_DATABASE_URL"
export NOTES_DELETE_TEST_DATABASE_URL="$UPLOADS_TEST_DATABASE_URL"
export QUOTA_TEST_DB_URL="$UPLOADS_TEST_DATABASE_URL"
export ACTIVITY_TEST_DATABASE_URL="$UPLOADS_TEST_DATABASE_URL"
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test --maxWorkers=6
pnpm test:e2e --maxWorkers=4 test/note-access.e2e-spec.ts test/profile-notes.e2e-spec.ts
pnpm build:prod
```

The transport test uses the real pinned S3 SDK against a local HTTP object-store
fixture, verifies signed private PUT/GET/DELETE and the absence of public ACLs.
It is not a claim that the live RustFS endpoint was reached. SQL/HTTP tests cover
session guards, quota concurrency, first binding, cross-text references,
visibility changes, 24-hour expiry, object-deletion retries and legacy copies.

## Budget comment extension (#475)

[Budget provenance and recovery](475-budget-comment-uploads.md) extends this same
store, quota lock and lifecycle with a separate external-comment identity. Its purpose
has no production release provider and carries this runbook's live-store hold forward.
Local note/response IDs never stand in for external provenance. Do not enable it from
fixture evidence or clear an ambiguous publication fingerprint to retry a POST.
