# Entity detail edits (#514)

Backend-only implementation of [work item 514](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/514) and [spec 17 §11.1](../specs/ui-ux/17-entities.md#111-edit-details). The form remains in #515. Target: `release/2.0.0`.

## API

- `PATCH /entities/:slug/details`: cookie session plus an approved entity claim. A reviewer alone is not a manager. All approved managers can edit. Other signed-in accounts and unknown entities receive 404 before input parsing; signed-out callers receive 401. Existing Origin/CSRF checks remain.
- JSON for text-only patches; multipart for logos. Fields: `name`, `description`, `website`, `x`, `github`, `cardano_forum`; multipart file `logo` and `logoRights=true`. Unknown keys, including supplied identities and reviewer flags, are stripped. No file URLs or storage keys are accepted from the client. An empty edit is refused.
- Description: 1–280 characters, nonblank, stored verbatim (including whitespace/newlines). Name: nonblank, maximum 200. Links: maximum 2,048 characters, HTTPS, no credentials or nonstandard port. X allows x.com/twitter.com and their www hosts; GitHub allows github.com/www.github.com; Cardano Forum requires forum.cardano.org. No arbitrary subdomains. Omitted fields are untouched; clearing/removing fields is not specified by this ticket and is not introduced.
- `GET /entities/:slug/details`: managers only; `{published,changes}`. Published values include provenance/date. Changes include old/new values, submission date, state (`pending`, `superseded`, `approved`, `declined`), decision date and refusal reason. Private claimant/reviewer identity is never returned. This read is for the editor; public reads retain their existing contract.
- `GET /entity-review/details?page=1&pageSize=24`: existing hidden reviewer guard/policy; paginated pending changes, oldest first. Same deployment list and configured network as #507. No new reviewer role or writable list.
- `POST /entity-review/details/entities/:entityId/decisions`: `{changes:[{id,decision:"approve"}|{id,decision:"refuse",reason:"…"}]}`, every waiting change of one entity decided together or not at all. Reason must be nonblank and at most 5,000 characters (422 otherwise). A change no longer waiting makes the whole save 409. The one-change `POST /entity-review/details/:id/decide` was removed in #615, once the rebuilt screens saved an entity's changes together. All manager/reviewer/file responses are `no-store`.

Description/social fields publish immediately with source `entity` (displayed as “From the entity”) and the database date. Name/logo/website retain the public value until approval. Changes serialize on the entity row; a partial unique index allows one pending change per field. Replacements retain private superseded history. Saving the current public identity value cancels a prior pending edit and appends a Record; an unchanged value with no pending edit is a no-op. Slugs never change.

All changes append fixed-label Records signed “The entity”. Reviewer decisions commit the publication/state change, Record and append-only private audit together. Approval adds “Reviewed change approved”. Refusal remains a private audit/Record entry (not in the public Record allow-list); its reason is available to every current manager through the editor read, not sent externally. No notification/email system is added.

## Logos

SVG is refused, as the ticket permits, rather than introducing a sanitizer. PNG uses `validateUpload()` content detection, full Jimp decoding and re-encoding (not just extension/MIME checks). Both dimensions must be at least 256 px; upload and normalized output must be at most 1,000,000 bytes. Decoded images are limited to 16 megapixels before decoding to bound memory. Multer enforces one file, 1 MB, bounded fields; size/type/consent errors name `logo`.

The literal statement “I have the right to use this logo, and 1694.io may show it.” is stored with uploader and server timestamp in `entity_logos`. The uploader is never taken from the body. The normalized PNG is put in the existing private RustFS store, not public IPFS: IPFS would expose an unreviewed logo permanently. Profile-style content validation and the guarded-upload storage boundary are reused rather than publishing first and trying to hide the address.

`GET /entity-logos/:uuid` streams PNG bytes with `nosniff`, never redirects or exposes a storage address. A current manager or listed reviewer can read a pending/refused/superseded image. Visitors and other accounts see 404; only the currently approved profile logo is public. Replaced public logos become private again. API paths in published logo values are relative to the API origin, not frontend static assets. Existing curated directory/static-logo rendering is unchanged; the existing public profile parser accepts the UUID path and resolves it against the configured API base, including deployments under an API path prefix. The editor form remains in #515. The public profile schema accepts only the new UUID API path or the existing curated asset paths.

Writes reuse `upload_object_delete` as a durable one-hour write intent. SQL metadata, pending change, Record and removal of that intent commit together after PUT. Failed/crashed transactions leave the intent for the existing guarded-upload cleanup to delete/retry. Successful rows retain their private objects for review history. RustFS credentials and cleanup configuration remain those of [#343](343-guarded-uploads.md). No new secret, service, bucket, feature flag or remote infrastructure is introduced.

## Migration and rollout

Apply `1796423000000-EntityDetails` after the existing registry, claims, provenance, review audit and guarded-upload migrations. Its `down()` drops only the two new tables, never immutable Records. Run the human-controlled `app-preview` deploy and later `production` as part of the ordinary release (not separately billed per feature). `weblate_screenshots` is optional and unrelated.

Smoke-check a manager and another account: a mixed patch, private pending image, approve/refuse, reason in the manager read, current image public after approval. No real external claim email is needed. Preview reviewer addresses must already be approved in the deployment list; empty test-network lists deliberately deny review access.

Rollback needs a data-aware step: before reverting application code/migration, restore any approved uploaded logo's previous curated value from `entity_detail_changes.old_value` (or remove that detail if it was absent), under authorized operations access. Older code cannot parse the new API image paths. Preserve immutable audit/Record history and retain objects until the retention decision is made; do not make the bucket public. Migration rollback alone does not restore previously published values.

## Verification

- Contract tests: verbatim text/length, host spoofing/HTTPS, explicit consent, identity stripping and mandatory refusal reason.
- HTTP/PostgreSQL lifecycle: real JWT strategy and approved-claim SQL; both managers; public profile unchanged until approval; immediate description; queue isolation; concurrent decisions; replacements/stale ids; private refusal reason; Record privacy; failure-injected atomic rollback.
- Image tests: real PNG decoder, forged MIME/bytes, SVG, undersized/corrupt/oversized PNG, rights timestamp, private serving to authorized accounts only, promotion on approval, old-image privacy, storage-failure rollback and durable deletion intent. The object store is a byte-preserving test double, not a live RustFS acceptance check.
- Use disposable local PostgreSQL through `ENTITIES_TEST_DATABASE_URL` (fallback `QUOTA_TEST_DB_URL`): `pnpm --dir backend exec vitest run --config test/vitest-e2e.config.mts test/entity-details.e2e-spec.ts --maxWorkers=6`. Unit tests: `pnpm --dir backend test --maxWorkers=6`.
- Root AGENTS/CLAUDE, contribution/readme guidance, stack spec 07, spec 17, implementation notes #496/#498/#500/#507 and prerequisite issue discussions were consulted. `.claude` constitution/spec paths mentioned by CLAUDE are absent in this checkout; the ticket-linked checked-in spec governs.
- GitNexus reports low-risk app wiring (one importer, no recorded processes); newer entity symbols are unindexed and its shared server cannot inspect this isolated clone for change detection. Caller searches and full inline diff review supplement that limitation. OCR is used only for file/rule selection, never an external reviewer.

### Review regression coverage

The public profile frontend is part of the approval boundary: an approved uploaded logo must not make the entire profile fail validation. `frontend/src/tests/lib/entityProfile.test.ts` covers uploaded UUID paths with absolute, relative and empty API bases, rejects malformed/traversal/foreign-host paths, and retains curated frontend asset URLs. Run `pnpm --dir frontend exec vitest run src/tests/lib/entityProfile.test.ts`.
