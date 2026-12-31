# Keep note response and proposal comment drafts (#899)

Part of the "Progressive web app" milestone. It builds the [draft rules](896-offline-data-rules.md#drafts) for note responses and proposal comments.

A person who loses the connection, or closes the tab or the installed app, finds the text and pictures again in the same box.

## Where each rule lives

| Rule                                                                       | Code                                                                       |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| One implementation for both composers                                      | `frontend/src/hooks/useTextDraft.ts`                                       |
| Stored in the same IndexedDB store as notes and profiles                   | `frontend/src/lib/textDraft.ts`, on `frontend/src/lib/profileDraft.ts`     |
| Opens only for the account and network that wrote it; signing out keeps it | The key holds both, and `profileDraft.ts` checks the signed-in account     |
| Deleted 30 days after the last edit                                        | `removeExpiredTextDrafts()`, when the site starts and when a box is opened |

## How it behaves

- Text and receipts are one record, so they are saved, aged and removed together.
- Every edit is saved at once. Storage that is full or switched off never blocks typing.
- The draft is removed when the server confirms the send, or when the person empties the box. A failed send keeps it. Nothing is sent by itself after reconnecting.
- Storage answers a moment after the box opens. Text typed before that is added after the kept text.
- Each save has its own id. A confirmed send removes only the save that was sent, so it does not delete newer text from another tab. While two tabs are open on the same box, the last edit is the one kept.
- A draft that the previous release left in an open tab is moved over the first time its box opens. This code can go 30 days after the release.

## Known limit

The server attaches a picture only within 24 hours of its upload (`backend/src/attachment/upload-bindings.ts`). A response restored later still sends, but an older picture is not attached and does not show. The person must add it again. Saved notes have the same limit.
