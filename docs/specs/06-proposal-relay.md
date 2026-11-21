# Proposal comment and poll response relay

## Scope and contract

This maintenance change targets `dev`, keeps the existing frontend, paths,
`{ data: ... }` envelope and successful response shape, and introduces no new
session or eligibility requirements.

- **R1:** Use the existing upstream error mapper for comment and poll writes.
  Preserve upstream 400/401/403 statuses; use 502 for other upstream failures
  (404 remains 404), and 503 when no response arrives. Write failures record
  only fixed context and status, with no response detail. Refresh and provider
  save failures use fixed diagnostics and public errors.
- **R2:** Both writes require a nonempty Authorization header before validation
  or upstream work. GovTool remains responsible for verifying it.
- **R3:** Validate and whitelist only these two request bodies. A comment requires
  a positive decimal string `bd_proposal_id` and nonblank `comment_text` up to
  2,500 characters, with optional positive decimal string `comment_parent_id`.
  Polls require a positive decimal string `bd_poll_id` and actual boolean
  `vote_result`. IDs are bounded to 20 characters. Drop other fields at both
  envelope and data levels. Invalid bodies return 400 before upstream work.
- **R4:** Read `dRepID` from the forwarded JWT without local verification and
  select the indexed DRep by its ID or raw hex (both frontend representations).
  Forward `votingPowerAda` unchanged as an ADA decimal string, or `'0'` for an
  absent DRep/amount/claim. GovTool verifies the token and determines eligibility.
  Do not use caller-supplied voting power, identity or user fields.
- **R5:** No frontend, new endpoints, schema migration or session policy changes.
  Comments remain available to non-DRep GovTool users.

## Test cases

`backend/test/proposal-relay.e2e-spec.ts` boots the real Nest controller, service,
route guard and pipe with mocked HTTP/database boundaries. It covers missing
headers, bad envelopes, blank/oversized comments, optional replies, nonboolean
votes, field filtering, indexed ADA values, raw-hex claims, zero fallbacks,
upstream status mapping and fixed diagnostics. Unit tests cover refresh and
provider-save errors, including a TypeORM query error carrying parameters.

## Verification and rollout

Run backend Jest, the relay HTTP suite, ESLint, TypeScript and the Nest build.
Use only local synthetic credentials and mocked GovTool responses. Operator
checks with the unchanged frontend remain: comment, reply and poll as a DRep,
and comment as a non-DRep. `app-preview` and `production` are manual pipeline
jobs for maintainers; deployment and remote verification are not part of this
implementation. After the approved rollout, maintainers can carry the change
forward to the release branch.
