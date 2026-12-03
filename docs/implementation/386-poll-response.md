# Poll response review (#386)

## Contract and authority

The existing private `GET /actions-proposals/:id/eligibility` response adds
`reasonText`, `drepName`, `network`, `publishedTo`, `pollId` and `signing`.
No route, migration or browser-held GovTool credential is added. Network is the
server's explicit `CARDANO_NETWORK` (mainnet, preview or preprod); missing or
unrecognized configuration leaves publication unavailable in the UI.

DRep identity and power are supplied by the existing verified session/Owner
provider and own governance tables, never by a wallet eligibility flag. Names
are presentation metadata and are rendered as text. Unknown names/power are
explicitly not published. Closed-cycle reads retain an owned response even
when a GovTool token has expired; they never enable a mutation.

The shared GovTool sign-in flow collects stake and DRep proofs. A first sign-in
may use a wallet key candidate solely as input to proof collection; a candidate
is not displayed as an identity and is never authority to respond. Existing
server challenge/login endpoints verify the proof. Only a fresh eligibility
answer can expose Review response. An expired, previously verified sign-in
first attempts the existing server-side refresh. Username and stay-signed-in
steps continue to use their existing shared dialogs. Cancelling proof collection
cannot publish a response, even if an already-issued wallet prompt returns late.

## Publication

Selection and Review do not write. The explicit Publish response action
rechecks eligibility, poll, identity, network and exact power. Changed details
require another review. The existing POST carries only the poll identity and
boolean choice, not a DRep identity or voting power. The backend remains the
write authority and applies its own cycle/ownership checks.

The publishing dialog has no dismissal or second submission path. A definitive
refusal preserves the choice and offers another review. A timeout/unknown write
outcome does not falsely say nothing was published or offer blind retry. A
private read confirms an accepted matching response when possible; otherwise
the reader is directed to inspect the result. Result, list and private eligibility
queries are invalidated after a write. List badges use server eligibility too.

The closed page has a separate read-only `ownResponse` integration slot; the
original response-action slot is still suppressed when a cycle closes.

## Boundaries and verification

Change/Withdraw controls remain #387, other-language copy #389, and real hot
wallet/login-file, deployed GovTool and session acceptance #390. No merge or
deployment is performed by this implementation. Local API stubs are not evidence
of those live-service paths. Public snapshots and their production authorities
remain the prerequisites delivered by #359, #360, #369, #373 and #474.

Unit coverage: server metadata/closed responses, every reader and dialog state,
exact request allow-list, duplicate prevention, private/public invalidation,
changed eligibility, failed reads, and non-poll groups. Browser coverage lives in
`cypress/e2e/Proposals/pollResponse.cy.ts`; run the production build followed by
`pnpm test:poll-response-browser`. It checks both themes, axe, focus and 375px
reflow on the actual proposal detail route with stubbed APIs.
