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
