# DRep replies in the Voting Center (#588)

- R1: A signed-in DRep who voted on the action can post one off-chain reply.
- R2: The author can edit and remove it; no other DRep can mutate it. UI and API both enforce 1–500 UTF-16 code units, with no blank messages.
- R3: Only the author and their current delegators can read the reply. A session, not a supplied DRep ID, determines the reader's scope.
- R4: Offer a reply after an indexed vote differs from a clear headcount lead. Reply remains available under Your vote for other indexed votes.
- R5: Post triggers a notice to current delegators who answered; edits do not send a new notice. Delivery is owned by #587 (spec 23 §4).

The full record (#585) and the event consumer (#587) are not on the release branch. The private Your record route hosts reply cards until the rest of the record arrives. The public action route never returns reply content.

## Private API

Every route uses the Voting Center session, expects `X-Governance-Credential` to match the current session, and sends `Cache-Control: no-store`. The header is an account-switch guard, not a credential or proof of ownership.

| Method | Path (under `/voting-center`) | Contract                                                                                                                                                    |
| ------ | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/actions/:action/reply`      | DRep only. `{ reply: { id, text } \| null }` for the calling DRep.                                                                                          |
| POST   | `/actions/:action/reply`      | DRep only. `{ text }` → `{ id, text }`; requires an indexed vote for that action and returns 409 if the DRep already has a reply.                           |
| PATCH  | `/actions/:action/reply/:id`  | DRep only. `{ text }` → `{ id, text }`; requires the existing reply to belong to the calling DRep and action, otherwise 404.                                |
| DELETE | `/actions/:action/reply/:id`  | DRep only; 204 on deletion, 404 when no owned reply matches.                                                                                                |
| GET    | `/record/replies`             | Delegator only. `?page=1` by default; `{ replies: [{ id, text, action, title }], hasMore }`, newest first. The server checks delegation again on each read. |

`:action` is the canonical lowercase `<transaction hash>#<certificate index>` reference. Reply IDs are opaque UUIDs suitable for #587's `DRepReplyPosted(replyId)` and `reply:{replyId}` dedupe key. The app does not send reply text in service logs or links.
