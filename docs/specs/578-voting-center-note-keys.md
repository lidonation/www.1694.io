# Voting Center note keys (#578)

## Key format

Sign the following exact UTF-8 bytes (LF between lines, no final newline):

```text
1694.io note key, version 1
Network: <mainnet|preview|preprod>
Stake: <canonical stake address>
Sign this only on 1694.io.
```

A DRep uses `DRep: <canonical drep ID>` (CIP-105 encoding of the key
hash), signs with CIP-95 against the 28-byte DRep key hash, and uses
`version 2` on first rotation. A delegator uses CIP-30 `signData` against
its 29-byte reward address. Only DReps publish. Wallet network ID alone
cannot distinguish Preview from Preprod: callers provide the configured
network explicitly, never a guess based on network ID `0`.

Verify the returned CIP-8 COSE_Sign1 in the browser against the payload,
protected address, public verification key and credential hash. Input key
material is the verified **raw 64-byte signature**, not the COSE wrapper.
Derive 32 bytes with HKDF-SHA256 using the UTF-8 salt
`1694.io note key / HKDF-SHA256` and the full signed message as `info`;
those bytes are the input scalar for X25519. The signature and private
scalar never enter storage, telemetry or HTTP payloads. Scope a key owner
to the connected governance session and clear it on sign-out, credential,
network or wallet change. The caller must handle the returned shared secret
as private. Never pass it directly as an encryption key.

Retain key versions independently. An old envelope identifies its original
recipient key; rebuild version 1 with its original message even after
publishing version 2. Compare the rebuilt public key with the expected
recipient key before using it. New envelopes use the latest valid indexed
DRep key; never replace the indexed key with an unconfirmed draft. Rotation
does not revoke access to old notes for anyone who obtained the old key.

## Announcement

`POST /voting-center/note-key/build` receives only `{credential, publicKey,
version}`. It builds a sponsored fee draft for the eligible DRep session under
label **16941**: `{0:1, 1:[0,<28-byte key hash>], 2:<32-byte X25519 public key>,
3:<key version>}`. Reuse the Voting Center fee partial-sign, submit and
status flow. The DRep hash is in the transaction's required signers. The
first announcement is v1; the route builds v2 only after a valid indexed v1.
The chain, not the application, determines ordering if separately signed
transactions land out of order. Avoid building a new draft when the previous
hash is pending. The sponsored transaction uses the existing quota.

The gateway reads label 16941 from native db-sync; do not restore the retired
local indexer. Use `dreps/{hash}/note-keys?kind=0&latest=true` for current
state and the per-version history for recovery. The gateway must have full
label coverage and matching signer proof. An empty successful gateway
response is not evidence that label coverage has been configured correctly.

## Preview acceptance (not yet run)

Keep `VOTING_CENTER_NOTE_KEY_PUBLICATION_ENABLED` unset until tested and keep
the private-note entry points unwired until the certified configurations are
known. Test on a dedicated Preview environment first:

1. For each wallet, exact extension version and hardware bridge/firmware, run
   `checkNoteKeyDeterminism` with the same credential and message twice, for
   each role and key version it claims to support. Include Ledger and Trezor
   through their bridges, reconnect in a fresh session, and record only the
   versions and outcome (never the signature). Refuse unsupported and
   non-deterministic configurations rather than silently accepting a new key.
2. Confirm Preview db-sync writes label 16941, preserving raw metadata bytes.
   Verify the gateway read on a known chain transaction and check that a
   mismatched required signer yields no valid announcement.
3. Provision the dedicated Preview fee wallet; build, partially sign and
   submit v1, then rotate to v2 after gateway read-back. Verify fee payer,
   required signer, newest key and v1 historical recovery. Do not treat
   submission as confirmation. Check the same draft hash after transport loss.
4. Wire the setup/waiting/declined/unsupported screens and first private-note
   save/resend triggers to the real flows (#577/#579). Add the browser request
   and storage assertions with the wallet mock. Public notes and answers must
   continue working when note-key setup is cancelled or unsupported.
