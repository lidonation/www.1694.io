# DRep-only notes (#579): sealed envelope v1

This slice provides the browser protocol only. It has no production caller,
network requests, or persistent storage. Do not expose a private visibility
option until the publishing and reading paths below are wired and verified.

## Wire contract

The file is UTF-8 JSON, `kind: "1694-sealed-note"`, `version: 1`, with an
`ephemeralPublicKey`, payload `nonce`, `keyCommitment`, ordered `recipients` (DRep, then author),
and `ciphertext`. Each recipient has `role`, `keyVersion`, `keyId`, `nonce`, and
`wrappedKey`. Values representing bytes are lowercase hex; key IDs are
BLAKE2b-256 of the raw 32-byte X25519 public keys. DRep key versions 1 and 2
are supported; the author is v1. The envelope contains no raw author public
key or explicit credentials, but key IDs are linkable and do not provide
anonymity. The CIP-179 choice and stake credential remain public.

Every file uses a new X25519 ephemeral key, random 32-byte content key, and
independent random 24-byte nonces. XChaCha20-Poly1305 encrypts the UTF-8 note
and wraps the content key separately to each recipient. Library ciphertext
includes its 16-byte authentication tag. XChaCha20-Poly1305 is not
key-committing, so `keyCommitment` is keyed BLAKE2b-256 (key: the content key)
of the UTF-8 label `1694-sealed-note/v1 key commitment`; readers check it after
unwrapping, so every recipient opens the same note. All associated data is UTF-8 JSON
from `JSON.stringify` over these arrays (not the raw JSON object order):

- Header fields: `[kind, version, ephemeralPublicKey, nonce, keyCommitment]`.
- Slot fields: `[role, keyVersion, keyId, nonce]`.
- Key wrap AAD: `["wrap", ...headerFields, ...slotFields]`. The wrap key is
  HKDF-SHA256 of the X25519 shared secret, with the raw payload nonce as salt,
  wrap AAD as info, and 32-byte output.
- Payload AAD: `["payload", ...headerFields, [[...drepSlotFields, drepWrappedKey], [...authorSlotFields, authorWrappedKey]]]`.

Upload `sealNote().bytes` unchanged and use its BLAKE2b-256 `hash` for the
CIP-179 anchor. The hash is not a CID. Verify downloads against the independently
indexed anchor before parsing or unlocking. Cap the streamed response at
`SEALED_NOTE_MAX_BYTES` before buffering it. The envelope only proves integrity
and recipient binding; use the indexed, signer-proved response for authorship.
Treat decrypted text as untrusted text, never HTML.

## Integration gates

- **Composer and IPFS:** [#577](577-delegator-signal.md) merged only the wire
  encoder. Use fresh gateway-derived signer, delegation, survey and closure
  checks in the prepare path. Use the current _verified_ DRep note key for
  that network and credential; show the private option disabled with a reason
  if no key exists. Acquire the author key through the local note-key session.
  Never upload plaintext for private mode or fall back to public automatically.
- **Reading:** wire the author open action and the DRep sentiment panel
  (#580). Unlock the version indicated by an anchor-verified envelope. Keep
  decrypted text out of requests, persistent storage, caches, and telemetry.
  Clear note-key sessions and rendered plaintext on wallet change or sign-out;
  discard results from opens still in flight. Compare the DRep key ID against
  verified historical keys as well as the current key: rotation is not
  redelegation, and a mismatch alone does not establish a predecessor.
- **Resend:** use current indexed delegation and open answers; preserve the
  choices. Review and reseal in browser for the current DRep in one sponsored
  transaction. No-note resend or public resend must be explicit, with the
  normal public-permanence warning. Re-check the recipient and open surveys
  before preparing the batch. Do not treat submission as indexed confirmation.
- **Acceptance:** Cypress must cover indexed redelegation and one batch, missing
  key, unavailable key/wallet, explicit fallback, and no private text or
  signature in requests or storage. Preview needs real wallet determinism,
  label 17 and 16941 read-back, and an exact-byte IPFS round trip.
