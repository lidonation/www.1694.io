# Profile drafts (#310)

A profile draft belongs to one account, one DRep and one network. Save draft
stores it on this device and does nothing else.

## The store

`frontend/src/lib/profileDraft.ts` is the only code that reads or writes a
profile draft. `useProfileDraft(drepId)` is its React entry point.

- **Where:** IndexedDB database `profile-drafts`, object store `drafts`.
- **Key:** `[schema version, network, stake address, DRep ID]`. A draft is
  restored only when all four match the signed-in account. Changing
  `PROFILE_DRAFT_SCHEMA_VERSION` leaves older drafts unread.
- **Content:** `values` (plain field values), `image` (the chosen picture as a
  Blob, when there is one), `baseHash` (the hash of the published metadata the
  draft was started from) and `savedAt`. Signing fields (`authors`, `witness`,
  `signature`, `signatures`) are removed from the values on every save and from
  the downloadable file.
- **States:** `none`, `saved`, `unsaved` and `failed`, with the last saved time.
  `saved` is reported only after the write has finished. A failed write keeps
  the form as it is and offers the current values as `profile-draft.json`.
- **Account or network change:** a write for an account or network that is no
  longer signed in is refused. The earlier account's draft stays on the device
  under its own key and is there when that account returns; it is never shown
  to another account and is not deleted on sign-out.
- **After publishing:** `retire` removes that one draft. It never undoes an
  upload or a transaction.

## What Save draft no longer does

- **No upload.** A new picture stays in the draft. In the publish dialog a
  draft with a new picture shows a notice and an "Upload picture and prepare
  file" button; nothing is uploaded before it is pressed, and the draft then
  points at the upload so it happens once. #315 replaces this dialog.
- **No signature.** The published document carries an empty `authors` list.
  `authors` is optional in CIP-100 and in the backend schema, and the signature
  stored before was made over the text "Verify DRep <id>", not over the
  document. The claim form still asks for the ownership signature it sends to
  the API, and keeps it in memory only.

## Drafts from before 2.0

On the first load `clearLegacyProfileDrafts()` removes `metadataJsonLd`,
`metadataJsonHash`, `isUpdating` and `signatures`, bare and under the
`account-draft:<network>:<stake>:` prefix, once, with no prompt and no notice
(spec 06, section 16.2). Nothing published is touched.

## Not changed here

The typed copy that profile forms keep in session storage for interrupted work
(#278) stays as it is: it is scoped by account, network and DRep, holds no
picture, and is not a saved draft. The page reads "Unsaved changes" until Save
draft has written to the store.
