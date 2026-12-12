# CardanoSigner sign-in (#276)

Darlington changed #276 on 27 November 2026: replace login-file creation and upload with the Ekklesia CardanoSigner copy/paste pattern. This overrides the reusable-file steps in UI spec 04 section 5, not browser-wallet sign-in. Target: `release/2.0.0`.

Reference: Ekklesia's `SignerCS.svelte`, `SignerCommand.svelte`, and [wallet integration](https://docs.ekklesia.vote/wallet-integration/). The signer runs on the person's own computer; no private key is requested by or sent to this site. No Ekklesia service is called, and no third-party signing website receives credentials.

## Requirements

- R1: The CardanoSigner tab replaces the login-file tab and reusable-file creation. Enter a key-based stake address, request data, copy command/data hex, paste CardanoSigner JSON, sign in without navigation. No file picker or download.
- R2: The server issues a random challenge bound to the canonical stake address, configured network, purpose, expiry and deployment. A challenge expires after ten minutes and is consumed atomically once across all API replicas, using the existing Redis connection. Invalid signatures do not consume it. No challenge or signature is logged or persisted in browser storage.
- R3: Accept `COSE_Sign1_hex` and `COSE_Key_hex` from CardanoSigner `sign --json --cip30`. Verify the actual signature, public-key/address binding, protected address and exact challenge payload on the server before issuing the existing JWT session. Wrong network, invalid address/JSON/signature, expired/replayed challenge and service failures have distinct recoverable states. Reject the retired login-file method.
- R4: The copyable command uses `--data-hex` and the configured network flag, never `--data-file`. Keep private keys outside the site. Copy success and failure are visible and announced. CardanoSigner documentation opens a new tab and says so.
- R5: Use the existing 480px Modal, UI SDK controls, tokens and message files. Announce numbered steps, label text areas, preserve keyboard focus, cancellation and no late sign-in after dismissal. Browser-wallet behaviour remains unchanged.
- R6: Reconnection may restore account display only with an unexpired JWT. A signed challenge cannot refresh a session. Preserve cold-wallet transaction capabilities and account-menu presentation without advertising a reusable file.
- R7: Tests cover real cryptographic fixtures, replay/concurrency/expiry, altered payload/address/network, request validation, copy failures, JSON parsing, cancellation and browser-wallet regression. Run affected frontend/backend suites and a browser smoke test.

## Contract

`POST /auth/cardano-signer/challenge` accepts `{ stakeAddress }`; returns `{ challengeId, stakeAddress, dataHex, expiresAt, networkId }`. Addresses are canonical key-based reward addresses. The payload is UTF-8, includes the deployment identity and random challenge id, and is signed verbatim with CIP-8/CIP-30.

`POST /auth/login` accepts the existing login shape with `method: "cardano_signer"` and `challengeId`. The signature fields carry the pasted COSE pair. Identity always comes from the verified challenge; the submitted stake key must match it. Error bodies use stable `code` values. The existing browser-wallet method is unchanged.

Redis challenges use TTL and compare-and-delete after successful verification. Issuance is limited to one live challenge per canonical address per 10 seconds: a repeat request inside that window, including one from someone else, receives the same challenge rather than an error, so nobody can lock an address out of sign-in. Redis failure fails closed. Network is derived from the existing Blockfrost deployment URL; an explicit validated `AUTH_NETWORK_ID` (`0` or `1`) can override it. An unrecognised/unconfigured network fails closed. `AUTH_LOGIN_DOMAIN` optionally names the deployment; it defaults to `1694.io`. Redis keys are namespaced by that name and network. Same-network deployments sharing one Redis database must set distinct public deployment names.

No persistent session-duration change (#277), DRep/multisig login expansion, transaction-signing redesign, Penpot edits, real private keys, production infrastructure changes, or automatic merge/deployment are included. The original reusable-file boards are superseded for content and flow; their modal anatomy/tokens still apply. Linked #287 owns real-wallet/hardware acceptance.

## Verification method

Retained tests include a public CardanoSigner 1.35.0 vector and generated Ed25519 proofs, rather than mocking cryptographic success. The public fixture was produced with `cardano-signer sign --json --cip30 --data-hex <fixture dataHex> --address <fixture stakeAddress> --testnet-magic --secret-key <public test seed key file>`. It is not a wallet credential.

Local runtime verification also uses an isolated Redis instance with persistence disabled and the pinned BullMQ adapter. Issue a fresh challenge, sign it with CardanoSigner 1.35.0, reject a corrupted proof without consuming it, then race two valid requests: exactly one must succeed and a replay must fail. Shut down only this local instance afterwards. No staging data or real keys are needed.

Browser tests under `cypress/e2e/WalletConnection` exercise 375/1280 px, both themes, copy feedback, failure/retry, in-place success and JWT-only restoration; the existing browser-wallet journeys remain. HTTP fixtures deliberately do not prove production backend wiring; the service, controller, real-signature and local Redis checks cover that separately. Hardware and human screen-reader acceptance remain #287; community translation remains #286.
