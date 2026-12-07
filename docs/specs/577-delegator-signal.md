# Delegator signals (#577): wire format and integration gate

The product contract is [spec 21](ui-ux/21-voting-center-delegator.md). This
slice adds the CIP-179 encoder and note-attachment format but does not
publish notes, request a wallet signature, or expose a new API or page.

## Wire contract

- One label `17` value `[1, [response, ...]]` for the whole transaction.
  Each response is a CIP-179 v5 map for role `3` with a stake key credential
  and one `[1, questionIndex, optionIndex]` answer (`optionIndex` 0–2, one per
  Yes/No/Abstain label). Indices must come from the
  server's selected survey, not from wallet claims or browser form data.
- If present, a public note is UTF-8 JSON with fields `version: 1`,
  `kind: "voting-center-public-note"`, and `note`. The limit is 5,000 Unicode
  code points. Preserve the exact bytes for upload and the BLAKE2b-256 hash.
  Only the `ipfs://` URI and hash enter the transaction. Notes for the DRep
  only (sealed to their key) are out of scope until #579.
- Use the same key hash for the metadata credential and the required signer in
  the #575 fee transaction. The wallet sends only its witnesses; the prepared
  body should not change.

## Before wiring the page or API

`release/2.0.0` removed the local CIP-179 writer in !973. Survey assignment
still reads the old tables. Do not prepare a transaction from them: a cached
survey may be cancelled, replaced, or past its end epoch and an indexed
answer may be stale. Use the gateway-backed action and survey assignment
from the R4/R5 cutover in [the chain-sync spec](remove-chain-sync.md); its
CIP-179 routes are in [infrastructure !479](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/merge_requests/479).
Verify Preview actually stores label 17 and that the gateway can read a known
response ([lidonation #920](https://gitlab.2lovelaces.io/lidonation/lidonation/-/work_items/920)).

The prepare path must re-check the proven delegator session, delegation,
current survey assignment and closure for the entire batch before making
notes public or creating a draft. If a reviewed target has closed, send
nothing and let the user explicitly review the remaining answers. Treat
unavailable ledger/index data as unavailable, not as an empty survey or an
unanswered action. Keep a submitted transaction pending by its hash until the
index sees that response; an earlier counted answer is not confirmation of a
change. The final acceptance check is a real Preview wallet submission and
index read-back.
