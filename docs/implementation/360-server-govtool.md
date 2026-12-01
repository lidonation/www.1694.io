# Server-held GovTool session contract

Target: release/2.0.0. Related work: #360, #474, #390.

## Requirements

- R1: The backend exchanges bounded, session-bound, one-use challenges and signatures. Only the server sees access and refresh tokens.
- R2: AES-256-GCM encrypted per-session credentials, no cross-session recovery, and serialized refresh; no credentials or upstream bodies in logs.
- R3: Comment/poll relays attach credentials on the server; session stake and independently proved current Owner DRep must match. Holder comments work without a profile claim; holder polls refuse.
- R4: Stored-token routes return metadata only, require the cookie and cannot select another wallet's sign-in. Legacy credential import is retired.
- R5: Frontend sign-in, username, refresh and consent call only the backend. Neither storage, modal props nor interceptors hold or attach GovTool credentials. Remove historical browser values.
- R6: Logout/account switch discard the browser session's GovTool sign-in, including concurrent in-flight exchanges. New sessions are unique, even for the same wallet.
- R7: Export/register the BUDGET_SESSION_CONTEXT producer; #474 owns consumer/registry/cycle integration. Live wallet/Preview acceptance is tracked with #390 and cannot be inferred from mocks.

## API

All `/auth/govtool` routes require the existing HttpOnly cookie and use no-store responses.
POST `challenge` accepts `{identifier}` and returns only `{message}`.
POST `login` accepts `{identifier,signedMessage:{key,signature,expectedSignedMessage}}`.
GET `status`, POST `refresh`, POST `consent` with `{staySignedIn}`, and PUT `username` with `{govtoolUsername}` return only `{authenticated,staySignedIn,user:{govtool_username}}`.
DELETE `/auth/govtool` discards the exchange for this session.

No browser-supplied access/refresh token is accepted, including the legacy OAuth endpoints. Stay signed in allows retaining the verified sign-in until the existing 1694 session expires; it never survives logout or wallet change. The session-only exchange still refreshes as needed while active.

## Rollout and recovery

Apply `1796161000000-GovtoolSessions` on the application database before starting
this version. Supply a dedicated random 32-byte `GOVTOOL_SESSION_ENCRYPTION_KEY`
as 64 hexadecimal characters, from the deployment secret manager; do not reuse
JWT_SECRET. PDF_BASE_URL must be HTTPS. Do not log request bodies/headers or Axios
errors in infrastructure. Nothing here changes or deploys runtime secrets.

New site JWTs carry a random jti. Existing cookies without it must reauthenticate
before using GovTool; other site sessions still work. The migration deliberately
discards unbound legacy GovTool OAuth records; it never imports them into a new
session. Rolling back cannot restore those sign-ins. Losing/rotating the key
invalidates existing encrypted records: stop this version, clear only the
`govtool_session` table, rotate the key on every replica and ask people to sign
in again. Never restore the old browser-token client or a plaintext credential
path as a rollback. Revert the feature only behind a disabled GovTool-write path.

Each session serializes exchange, refresh and revocation on a PostgreSQL
transaction advisory lock. Logout writes an encrypted tombstone until cookie
expiry; an in-flight exchange cannot recreate it. Expired rows are swept in
bounded batches during session operations. Infrastructure must limit request
rates and restrict DB access/backups. Upstream calls have a timeout and cannot
follow redirects. Encryption is authenticated with the session id as AAD.

The Owner input is an independently verified fresh challenge signed by the
DRep key, not the upstream JWT's dRepID nor a profile-claimed flag. The producer
re-verifies key control and checks the current active, non-script, non-retired
registration in the local chain table on every resolution; the stake proof must precede DRep
verification in the same browser session. This permits unclaimed Owner DReps.
GovTool-issued identity claims must agree with those independently proven ids.
Full local poll/response/cycle refusal authority remains #474, not this exchange.

Declining or dismissing the keep-sign-in dialog discards the server-held sign-in,
so the next user action signs again; choosing
to stay signed in reuses/refreshes the server-held sign-in for this site session.
Both end at logout/account switch or site-session expiry. Legacy reusable login
files are already retired on this baseline: live acceptance must use a hot wallet
or fresh CardanoSigner message, not resurrect that insecure login-file protocol.

Wallet adapters use reward-address and DRep identifiers in hex on the GovTool
wire. The server preserves that upstream shape but canonicalizes both request
proof identities and exchange/refresh identity claims to bech32 before matching
the site session. Legacy and CIP-129 key DRep encodings are supported; script
stake/DRep credentials are not silently treated as a proved key Owner.
