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

## Release dependencies

- #587 must deliver `DRepReplyPosted` on successful creation only, with the stored reply ID as the dedupe key. Resolve recipients from current delegation and counted answers to that action; do not broaden the audience to all sign-ins. Before adding to the notification drawer, verify how a formerly eligible recipient loses access after redelegating or when the author removes the reply. Do not copy private text into unguarded notification payloads. This branch neither emits nor delivers notices.
- #585 should render the same private replies on the corresponding action cards without changing the historical-alignment rules. Reply access follows current delegation; alignment does not.
- The reply copy ships in English; other locales use the standard message fallback until it is translated.

## Preview acceptance

1. With an indexed DRep vote that differs from a clear headcount lead, open Your vote, submit a 500-character reply, and verify no wallet transaction is requested. Repeat with a matching vote and check the generic Reply button is present without the prompt.
2. In a separate browser session, sign in with a current delegator and check Your record. Check a wallet delegated elsewhere sees no reply. Change delegation and verify after refreshing that the former DRep's text is no longer returned.
3. Edit, refresh the record, then remove and refresh again. Check keyboard navigation, dialog focus, the limit and error messages at phone and desktop widths.
4. After #587 lands, verify only eligible respondents receive one notice, editing sends none, and removal or redelegation cannot expose the text through a notice.
