# Cookie session contract (#288)

Started at 2026-11-27 22:28:44 UTC. Base and target: `release/2.0.0`.

## Requirements

- R1: Login puts the session JWT only in a host-only HttpOnly, Secure, SameSite=Lax, Path=/ cookie. Its Max-Age matches the JWT expiry. No access token is returned to the browser body.
- R2: Guarded requests accept only the cookie; missing, invalid, expired, duplicate or legacy-header credentials fail. Session lookup exposes only the signed-in stake address, login method and ISO expiry.
- R3: Credentialed CORS names configured exact origins. All unsafe methods require an allowed Origin, including login and logout; missing and opaque origins fail closed.
- R4: Frontend requests include credentials and never read or write the old session token. Initialization removes obsolete local/session storage values.
- R5: Reload restores the server session without signing again, preserving wallet identity/network checks. Logout clears the cookie; queued login/logout mutations prevent late login responses restoring a signed-out session.
- R6: Document configured origins and same-site host requirements for Preview, production and local development; preserve the existing 24-hour lifetime and separate GovTool behavior.
- R7: Real Preview sign-in, protected action, reload, script-readability inspection and sign-out remain manual acceptance when a real wallet is available.

## Locked API and cookie contract

Cookie: `__Host-session1694`, with no Domain attribute. `SESSION_LIFETIME_SECONDS`
is the source of the JWT duration and reported expiry. Rounding down cookie
Max-Age to whole seconds never extends the signed token's lifetime.

- POST `/auth/login`: `{ user, session: { stakeKey, loginMethod, expiresAt } }`.
- GET `/auth/session`: `{ stakeKey, loginMethod, expiresAt }`; 204 when the request
  carries no session cookie; 401 when the cookie is expired or not valid.
- POST `/auth/logout`: clears the cookie, including when already signed out.
- `AUTH_ALLOWED_ORIGINS`: required comma-separated exact origins. See backend README.

The backend still uses the JWT internally; only the controller emits the cookie.
JWT strategy preserves the existing signature identity and adds session metadata.
Frontend restoration uses the server's login method and stake address, never local
provider hints as authority. CardanoSigner needs no wallet extension to restore.

## Sources and decisions

The ticket and its discussion, related-ticket descriptions, root agent/contributor
guidance, wallet/ownership specification, release stack decisions, existing wallet
implementation contracts, authentication services/providers/guards, package and
Vitest configurations, Cypress fixtures, chart host configuration and CI jobs
informed this change. The referenced `.claude` constitution/spec directory does
not exist; current `docs/specs` and #288 supply the requirements.

The user accepted the release target, 24-hour lifetime, unchanged GovTool scope
and branch name. #277 owns two weeks; #278 owns ended-session recovery. The user
later explicitly requested moving #288 to In Review when its MR is created.

Current chart hosts share `1694.io`. Use localhost for both local browser/API
ports; Secure stays enabled. No deployment settings or live data were changed.
No documented usable test-wallet seed fixture was found. No seed was displayed.

GitNexus was rebuilt before edits. Auth methods are LOW risk; the frontend auth
class is MEDIUM (three direct dependants, 59 reachable symbols). Combined graph
diff reports HIGH/seven flows, including line-shift matches in unchanged controller
methods; manual diff/call-site review supplements it. Generated agent-file changes
were removed. An unrelated existing CIP reader CSS edit and cardano-listing
directory are excluded from this work.

## Verification and remaining acceptance

Retained backend HTTP tests exercise real JWT strategy/guard behavior, cookie
attributes, session metadata, legacy-header denial, malformed/duplicate/expired
cookies, protected mutation, CORS and origin rejection, logout and invalid config.
Service coverage checks signing duration and reported expiry. Frontend tests
exercise credentials, legacy-token deletion, both providers, changed-account
rejection, signed-out reload, cancellation/late login and storage-blocked logout.
Cypress fixtures now model GET session and POST logout instead of stored tokens.

The full frontend run exposed a pre-existing CIP source test teardown racing its
background saved-file write. The test now waits for the persisted refresh before
cleanup; production CIP code is unchanged. No retries or skipped tests were added.

Node 26.13.1 (official SHA-256 verified), pnpm 12.21.0: frontend unit tests pass
(820); backend unit/SQL tests pass (459, including the four optional SQL cases
enabled against the disposable PostgreSQL instance); queue unit tests pass (93).
All three package builds and type checks pass; format checks and lint error checks
pass (existing warnings remain). The changed wallet Cypress specs pass 19/19 with
retries disabled, on the production Preview-configured build at 375/1280 and the
existing intermediate sign-in widths. Their wallet/backend responses are mocked.

Isolated PostgreSQL/Redis verification passes activity HTTP/SQL (12) and app
bootstrap (1). The app test needs `NODE_OPTIONS='--no-experimental-strip-types -r
ts-node/register' TS_NODE_TRANSPILE_ONLY=true` because TypeORM dynamically requires
decorated TS entities. The raw e2e script also discovers an existing fully
commented-out DRep claim file and reports no suite; no tests were disabled or
removed. Remote CI is not watched, triggered manually or used as proof.
Real Preview wallet acceptance (R7) has not been performed and is not replaced by
mocked browser fixtures. Before rollout, configure AUTH_ALLOWED_ORIGINS, run the
manual website deploy, then complete R7. Production deployment remains manual.

The task corrects existing session behavior; time is not logged (fix).
