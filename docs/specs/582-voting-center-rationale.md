# #582 Voting Center rationale contract

> R1's device-local draft text is superseded by
> [Ballot rationale drafts](ballot-rationale-drafts.md): the text is kept with
> the ballot entry on the server.

- R1: Reopen a device-local draft from the queue's action review. Partition by
  configured network, verified DRep credential and canonical `tx#idx`. No server
  draft, no note ID or title in storage. Editing clears the current publication.
- R2: Use the owner rationale's editor and Markdown renderer and the owner-only
  note picker. Notes authorization stays with the existing profile session;
  the profile wallet must match the Voting Center DRep. Copying is independent:
  the source note is never updated. Private copies require an acknowledgement.
- R3: Review a frozen CIP-100 document (UTF-8 byte length and BLAKE2b-256 hash)
  derived from 1–10,000 UTF-16 code units of non-blank rationale. Warn that
  publishing makes it public even if never voted. Failed upload keeps the draft.
- R4: `POST /voting-center/actions/:action/rationale` takes the expected DRep
  `credential` and `metadataText` (the reviewed JSON string), verifies the DRep
  cookie and live action, pins the unchanged UTF-8 bytes and returns `{ url }`
  with an `ipfs://` address. No build, signature, submission or vote write.
- R5: `readPublishedRationaleAnchor(scope)` returns a Mesh `Anchor` or `null`.
  #583 supplies the separate vote submission and consumes that handoff. #593
  fills the checklist slot; the page does not store or evaluate marks here.

The new page follows the shipping `/voting-center/actions/[id]/…` route
convention. It reuses the release queue/review data and the existing CIP-100
builder and hosting state (no new document format or transaction flow).
