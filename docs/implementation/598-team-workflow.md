# Voting Center team workflow (#598)

Spec: [team and script DReps, §15](../specs/ui-ux/24-voting-center-team-and-script-dreps.md). This branch slice started at `e73623ad` on `release/2.0.0` and builds on !1007 and !1077. Local development began 2026-12-11 15:36 UTC.

| Acceptance criteria | Covered by this slice | Still needed |
| --- | --- | --- |
| 1 | DRep registration and credential kind resolution; native script hash verification, signer enumeration and session-bound signer setup API | Team wallet UI, deployed gateway and CIP-95 wallet integration tests |
| 2 | Network, credential, policy and member schema; one-use stake-address invitations with 14-day expiry | Ada Handle lookup, invitation UI, removal and key rotation |
| 3–4 | Draft versions, checklist, approval transitions, authenticated draft routes with HTTP 409 conflicts, draft event history and atomic signing discard | Team history, queue/review UI and live-action gating |
| 5–8 | Existing proof/witness helpers; draft discard tombstone | Build and funding, Plutus evaluation, persistent witnesses and submission, expiry/rebuild, Preview acceptance |
| 9–11 | — | Team note keys, six notices, complete light- and dark-theme responsive UI and six catalogs |

## Integration invariants

- Never derive a team subject or signer role from request fields. The internal draft store requires the caller to authenticate the subject and resolve signer eligibility against the current trusted chain state. The migration and store are not public API authorization.
- Serialize membership, approval-policy, draft and signing mutations on the same team row. Membership changes and signer eligibility reconciliation must invalidate obsolete approvals and sessions before allowing a build or submission. Reject stale draft revisions without revealing draft state to nonmembers.
- Persist and authorize canonical transaction bytes before signing requests. Submissions must re-check the current membership and draft revision under the same team lock. No transaction submission is implemented here.

## Local verification

Run `TEAM_TEST_DB_URL=<isolated Postgres URL> pnpm test src/voting-center/team` from `backend`. The SQL tests use an isolated schema and check concurrent saves, membership/scope separation, historical versions and atomic session discard. The chain tests use the documented gateway shape and real Cardano serialization to check script hashes. These are local tests, not Preview evidence.
