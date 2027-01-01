# Backend request validation (Zod)

## Source and scope

Darlington decided for `release/2.0.0` that the backend uses **Zod** as its single validation library and that validation is actually enforced on request input. `joi`, `class-validator` and `class-transformer` are removed. Before this change no `ValidationPipe` was registered, so the class-validator decorators never ran, and Joi only described CIP-100 metadata.

This covers `backend/` only. `queue-backend` takes no HTTP input and keeps no validation library.

## Rules

- **V1 — one library.** Request, metadata and environment schemas are Zod (same major as the frontend, 4.x). No other validation dependency.
- **V2 — per-argument pipe.** Every controller argument that comes from the client goes through `ZodValidationPipe` (`backend/src/common/validation/zod-validation.pipe.ts`), the Nest pipes-guide pattern: `@Body(new ZodValidationPipe(schema))`, `@Query(new ZodValidationPipe(schema))`, `@Param('id', new ZodValidationPipe(schema))`. There is no global pipe; an argument without a pipe is unvalidated, so new endpoints must add one.
- **V3 — the parsed value is what the handler sees.** Defaults, integer parsing and stripped keys come from the schema. Handlers do not re-parse.
- **V4 — schemas match the frontend.** Each schema was shaped from the frontend caller (`frontend/src/services/requests/*`, the hooks and components that build the payload). A legitimate frontend request must never get a 400. When the frontend changes a payload, change the schema in the same MR.
- **V5 — unknown keys are stripped, not rejected.** Bodies and queries use `z.object` (strip). This keeps older or richer clients working and stops mass assignment: the note, DRep and OAuth update paths copy body keys onto stored rows, so only declared fields may reach them. The exceptions keep data verbatim:
  - `POST /actions-proposals/:id/comments` and `/poll/votes`: the `data` record is forwarded untouched to the proposal discussion API, which validates it. Only the `{ data: {...} }` wrapper is checked.
  - `POST /dreps/metadata/save`: the JSON-LD `metadata` document is kept as sent (it is hashed and pinned).
  - The CIP-100 metadata schema rejects unknown keys (V8), because Joi did.
- **V6 — no value rewriting.** Strings are not trimmed or lower-cased on the way in (exception: `sortOrder` is compared case-insensitively). "Not blank" checks do not change the stored value.
- **V7 — 400 shape.** A failed parse throws `BadRequestException` with:

  ```json
  {
    "statusCode": 400,
    "error": "Bad Request",
    "message": "Invalid request body: visibility: Invalid option: expected one of \"everyone\"|\"delegators\"|\"myself\"",
    "issues": [
      { "location": "body", "path": "visibility", "code": "invalid_value", "message": "Invalid option: expected one of \"everyone\"|\"delegators\"|\"myself\"" }
    ]
  }
  ```

  `message` is always one string (the frontend shows `error.response.data.message`). `location` is `body`, `query` or `param`; `path` is dotted (`signatures.0.key`), empty for the whole input. A missing upload on the attachment endpoints uses the same shape with `path: "attachment"`.
- **V8 — CIP-100 metadata.** `backend/src/common/schemas/cipMetadataSchema.ts` is a port of the Joi schema with identical acceptance: closed objects, non-empty plain strings unless Joi allowed `''`, `null` never accepted, free-form `@context.body`/`@context.authors`. The spec records Joi 18.3.2's verdict on 43 inputs; Zod agreed on all of them before Joi was removed. `validateMetadataStandard` still throws `INCORRECT_FORMAT` on failure. It has no caller today; `/dreps/metadata/validate` only checks reachability and hash.
- **V9 — environment.** `ConfigModule.forRoot({ validate: validateEnv })` checks known keys (`backend/src/common/validation/env.schema.ts`). Every key stays optional, because each has a default or guarded fallback. A value that is set must be well formed (ports are integers 1–65535, `*_URL` values are absolute URLs), so a typo fails at boot. Empty values count as unset. Values are checked, not converted: `ConfigService` returns the same strings as before. Unknown keys pass through.

## Shared primitives

`backend/src/common/validation/primitives.ts`:

| Primitive | Accepts | Notes |
| --- | --- | --- |
| `intLike` | JSON integer or `^-?\d+$` string | Same strings as Nest's `ParseIntPipe` |
| `pageNumber(d)` | integer ≥ 1, default `d` | Replaces `DefaultValuePipe` + `ParseIntPipe` |
| `pageSize(d, max = 100)` | integer 1..max, default `d` | |
| `numericIdString` | `^[1-9]\d*$` | Kept as a string for services typed `string` |
| `routeId` | non-empty string ≤ 512 | Voter ids, stake keys, hashes in the path |
| `stringList` | one value or repeated key | Always an array |
| `lenientQuery(s)` | `''`, `'undefined'`, `'null'` → absent | Only on the timeline query, whose client writes `key=undefined` |
| `hexBytes` | even-length hex | Transaction CBOR |
| `nonBlankString` | at least one non-space character | Value kept as sent |

## Endpoints

| Endpoint | Input checked | Unknown keys | Frontend caller |
| --- | --- | --- | --- |
| `POST /auth/login` | `stakeKey`, `signature`, `signatureKey` non-empty; `method` ∈ `hot_wallet`/`login_file`; `address?` | strip | `userLogin` (`authService.ts`, `UpdateProfileStep2.tsx`) |
| `POST /auth/signatures/verify` | `{ signatures: { vkey, signature }, address }` | strip | `verifySignatures` |
| `POST /auth/login/verify-sigs`, `/login/link-sigs-to-drep` | `{ payload: { vkey, signature } }` | strip | `verifyLoginFileSigs` |
| `POST /auth/witnesses/verify` | `{ witnessSet: { vkey, signature }, address }` | strip | `verifyWitnessSet` |
| `GET /auth/oauth/providers` | `stakeKeyBech32` required | strip | `getOAuthProviders` |
| `GET /auth/oauth/provider`, `/provider/check` | `stakeKeyBech32`; `provider` ∈ `govtools` | strip | `getOAuthProvider`, `getCheckOAuthProvider` |
| `POST /auth/oauth/add` | `provider`, `accessToken`, `stakeKeyBech32` required; `refreshToken`/`providerUserId` string or null; `expiresAt` date string or epoch ms within the JavaScript Date range, or null; `metadata` object or null | strip | `createOAuth` (`usePdfTokenManager`) |
| `POST /auth/oauth/update` | `stakeKeyBech32` required; other OAuth fields optional | strip | `updateOAuth` (sends `PUT`, see notes) |
| `POST /auth/oauth/refresh` | `stakeKeyBech32`, `provider` | strip | `initiateRefreshOAuth` |
| `DELETE /auth/oauth/delete` | `stakeKeyBech32`; `providerId` integer ≥ 1 | strip | `deleteOAuth` |
| `GET /notes/all` | `stakeKeys` object **or** `stakeKeys[stakeKey]`/`stakeKeys[stakeKeyBech32]` keys; `currentNoteCursor` integer ≥ 0; `request?` | strip | `getNotes` |
| `DELETE /notes/:id` | one positive int4 `id`; identity from session only; confirmation required before calling | body/query unused | confirmation dialog (#352), API contract in `note-hard-delete.md` |
| `GET /notes/:id/single` | `id` positive integer | — | `getSingleNote` |
| `POST /notes/new`, `/notes/:id/update` | `title` not blank, `content`, `stake_addr`, `drep` non-empty; `visibility` ∈ `everyone`/`delegators`/`myself`; `tag?` string[] | strip | `NewNoteForm`, `UpdateNoteForm` |
| `GET /dreps` | `page` ≥ 1 (1), `perPage` 1..100 (24), `s` (''); `sort`, `order`, `onChainStatus`, `campaignStatus`, `includeRetired`, `type` free strings | strip | `getDReps` (`DRepsTable`, list page URL params) |
| `GET /dreps/verify-ownership` | `voterId`, `drepId` required | strip | `verifyOwnership` |
| `GET /dreps/media` | `assetUrl` required | strip | image `src` URLs |
| `GET /dreps/:id/drep`, `POST /dreps/:id/update` | `id` positive integer | — | `getSingleDrep`, `postUpdateDRep` |
| `GET /dreps/:voterId/activity` | `endTimeCursor`/`startTimeCursor` integer ≥ 0; `filterValues` one or many; `minItems` 1..100 (10); `recursionDepth` ≥ 0 (0); `maxRecursionDepth` 0..5 (3); `loadDirection` `older`/`newer` (older); literal `undefined` = absent | strip | `getDRepTimeline` |
| `POST /dreps/new`, `/dreps/:id/update` | `signatures` ≥ 1 of `{ signature, key, type: drep/signer }`; `stake_addr?`, `voter_id?`, `drep_bech32?` | strip | `NewProfile`, `UpdateProfileStep2` |
| `POST /dreps/metadata/validate` | `hash`, `url` non-empty (URL format not checked: unreachable stays `200 URL_NOT_FOUND`); `standard?` `CIP100`/`CIP119` | strip | `postMetadata` (`SubmitMetadataModal`) |
| `GET /dreps/metadata/limits` | none, read-only canonical profile limits | — | New Profile / Edit Profile / image picker |
| `POST /dreps/metadata/save` | `metadata` compact JSON ≤ 1 MiB, required name and profile field/link/payment rules from spec 06 §16.1 | document verbatim | `postAddMetadataAttachment` |
| `GET /dreps/:voterId/delegators` | `page` (1), `perPage` 1..100 (24), `sort?`, `order?` | strip | `getDRepDelegators` |
| `GET /dreps/:voterId/gov-actions-votes` | `page` (1), `perPage` 1..100 (6) | strip | `getDRepGovActionsVotes` |
| other `GET /dreps/:voterId/*`, `/:stakeKey/profile-data` | id non-empty ≤ 512 | — | various getters |
| `GET /voters/:voterIdentity` | stake address of this network (bech32, or the hex a wallet reports) or DRep ID, checksum included | — | `getVoterDataByIdentity`, `get_voter` agent tool |
| `GET /voters/:stakeKey/delegation` | id non-empty ≤ 512 | — | `getAdaHolderCurrentDelegation` |
| `GET /voters/:stakeKey/payments-before-governance` | stake address of this network (bech32, or the hex a wallet reports), checksum included; a DRep ID is 400 | — | `getWalletEarlyPayments` |
| `GET /voters/:voterIdentity/governance-actions` | `page` (1), `perPage` 1..100 (6) | strip | `getVoterGovActions` |
| `GET /comments/:parentId/:parentEntity` | `parentId` positive integer; `parentEntity` ∈ `note`/`comment` | — | `getComments` |
| `POST /comments/:parentId/:parentEntity/add` | params as above; `comment` not blank, `voter`; `rootEntity` ∈ `note`/`comment`; `rootEntityId` positive integer | strip | `postAddComment` (`SingleNote`, `Comment`) |
| `POST /comments/:parentId/:parentEntity/remove` | params; `comment`, `voter` | strip | `postRemoveComment` |
| `POST /reactions/add`, `/remove` | `type` ∈ `like`/`thumbsup`/`thumbsdown`/`rocket`; `parentId` positive integer; `parentEntity` ∈ `note`/`comment`; `voter` | strip | `postAddReaction`, `postRemoveReaction` |
| `GET /notifications/:recipientId/all`, `POST /:notificationId/read`/`unread` | numeric id | — | `getUserNotifications`, `postMarkNotificationAs*` |
| `POST /notifications/:recipientId/new` | `title`, `message`; `type` ∈ `info`/`warning`/`error`; `isRead?`, `isArchived?`, `isPersistent?` booleans | strip | `postCreateNotification` (no UI caller) |
| `POST /attachments/add` (multipart) | file `attachment` required; `parentEntity?` ∈ `drep`/`note`/`comment`; `parentId?` digits representing a safe integer, or `"null"` | strip | `MultipartDataForm` |
| `POST /attachments/ipfs/add` (multipart) | authenticated; file `attachment` content is JPG/PNG, ≤ 5,000,000 bytes (multer streaming cap) | — | `postAddAttachmentToIPFS` |
| `GET /attachments/:attachmentName`, `/ipfs/:ipfsHash` | non-empty ≤ 512 | — | attachment URLs |
| `POST /misc/submit-tx` | `tx` even-length hex | strip | `postSubmitTx` |
| `GET /misc/tx/:hash/exists`, `/address/:address/utxos`, `/stake-addr/:address/payment` | non-empty ≤ 512 | — | matching getters |
| `GET /actions-proposals` | `page` (1), `pageSize` 1..100 (12), `s` (''), `sortBy?`, `sortOrder` `asc`/`desc` (asc, any case), `category?`/`committee?` comma lists | strip | `getActionsProposals` |
| `GET /actions-proposals/freshness` | `thresholdDays?` single string; clamped in the handler as before | — | dashboard |
| `GET /actions-proposals/:id[/comments\|/polls]` | non-empty ≤ 512 | — | `getActionProposal*` |
| `POST /actions-proposals/:id/comments`, `/poll/votes` | `{ data: object }` | top level strip, `data` verbatim | `postProposalComment`, `postProposalVote` |
| `GET /proposals` | `query` string (may be empty) | strip | `getProposalByHashQueryString` |
| `GET /proposals/:id` | non-empty ≤ 512 | — | — |
| `GET /metrics` | `s?`, `category?`, `committee?` single strings | strip | `getAllMetrics` |
| `GET /metrics/catalyst-proposals/:username` | non-empty ≤ 512 | — | — |
| `GET /analytics/treasury` | `from?`, `to?` nonnegative int4 epochs; future end clamped; reversed range 400; absent period last 73 epochs | strip | Analytics Treasury (#477); UI consumer follows in #481 |
| `GET /entities/:slug/awards` | no query; unknown slug 404, retired slug `{ slug, redirected }` | — | no UI yet (#887), see `docs/entity-awards.md` |
| `GET /entities/:slug/body-of-work` | no query; unknown slug 404, retired slug `{ slug, redirected }` | — | no UI yet (#890), see `docs/specs/890-body-of-work-api.md` |
| `GET /entity-review/entities/:entityId/ties` | reviewer cookie session; stable entity id; page ≥ 1 and pageSize 1..100 (24) | strip | reviewer foundation #507; no UI yet |
| `POST`, `DELETE /entity-review/entities/:entityId/ties` | action/proposal target and nonblank basis ≤ 20,000 chars; identity/network from session policy only | strip | reviewer foundation #507; no UI yet |
| `GET /healthz/*`, `/misc/epochs/first`, `/misc/metrics`, `/dreps/epochs/latest/parameters` | no input | — | — |

## Behaviour a client can notice

- Malformed input now gets `400` with the V7 body instead of reaching the service. Before, it caused a `500`, a database error, or was silently accepted.
- `GET /notes/all` reads the stake keys the frontend sends. Express 5's simple query parser had turned `stakeKeys[stakeKey]=…` into a flat key, so since the Express 5 upgrade the handler always saw `stakeKeys` as missing. It now gets them again, as on 1.x, so the connected user's `delegators`/`myself` notes are included.
- `GET /auth/oauth/providers` without `stakeKeyBech32` is now a 400. Before, the empty filter could match every row.
- Paging and timeline integers reach the services as numbers, not strings. This fixes `recursionDepth + 1` string concatenation when a client set it. Page sizes are capped at 100 and `maxRecursionDepth` at 5.
- Bodies lose undeclared keys. For example `POST /notes/:id/update` can no longer overwrite `id`/`author`, and `POST /auth/oauth/update` can no longer overwrite `id`.
- `POST /attachments/add` and `/ipfs/add` without a file return 400 instead of a 500.

## Adding or changing an endpoint

1. Write the schema next to the controller (`<module>.schemas.ts`, or the module's DTO file for bodies), and export the type with `z.infer`/`z.output`.
2. Attach `ZodValidationPipe` to each `@Body`/`@Query`/`@Param`. Import schema types with `import type` (decorator metadata plus `isolatedModules`).
3. Check the frontend caller and add a row above.
4. Add accepted/rejected cases to `<module>.validation.spec.ts`. `backend/test/helpers/validation-test-app.ts` boots the controller over HTTP with mocked services.
