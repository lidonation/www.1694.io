# Entity review foundation (#507)

Implemented for review, not deployed. Source: [work item 507](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/507) and [Entities spec](../specs/ui-ux/17-entities.md), especially sections 11.3, 14 and 15.1.

## Boundary

This ticket's final scope paragraph owns the reviewer list, guard, private audit,
tie routes and Record writing. Claims (#508), disputes (#509), checked details
(#514), wallet links (#516/#520), their queues and their decisions remain with
those tickets. No queue placeholders, reviewer UI or external communication are
introduced here. The module exports the guard/policy and transaction writer for
those implementations; extend the typed decision labels with their tests when
adding a decision. A decline must not expose claimant details via public Records.

## Deployment-owned access

`backend/src/auth/entity-reviewers.json` is versioned configuration bundled in the
backend image by the TypeScript JSON import. It contains the two mainnet addresses
approved in the ticket and a third approved on 30 December 2026. Preview and preprod are empty, denying all access until
test-wallet-only addresses are reviewed, committed, built and deployed. There is
no manager-writable table, admin endpoint, JWT reviewer flag or cached permission.
Removing an address in a deployed revision denies its still-valid session on its
next request. Replace all backend replicas when revoking access; an old replica
continues using its old deployment configuration until replaced.

`CARDANO_NETWORK` must be exactly `mainnet`, `preview` or `preprod`. Unknown/unset
networks deny access. Reward **key** addresses are parsed and re-encoded with the
same Cardano serialization library as sign-in; mainnet credentials cannot enter
a test-network list. Malformed entries fail that network closed. Preview and
preprod share Cardano network id 0, so their separate deployment lists are the
boundary between those two networks.

The guard runs Passport's existing cookie/JWT strategy, then the live allow-list
check. Missing, forged, expired, revoked or unlisted sessions all receive the
same 404 before route input is validated, with the body Nest's router sends for
a path that has no route (`Cannot <METHOD> <path>`). An approved entity claim adds no
reviewer permission. Review replies, including guard-denied replies, are
`Cache-Control: no-store`. The application's existing CORS/Origin middleware still
runs first: unsafe requests without an allowed Origin retain its 403, not a
weakened CSRF policy.

## Tie API

All routes are under `/entity-review/entities/:entityId/ties` and require that
guard. Entity ids are stable `ent_…` ids, not slugs. The network and reviewer come
only from the validated session/policy, never request fields.

- `GET`: `page` (default 1), `pageSize` (default 24, maximum 100). Returns
  `{data,page,pageSize}` with action/proposal discriminants, target ids, basis and
  recorded date. Reads are network-scoped and ordered on one repeatable snapshot.
- `POST`: create a tie, returning 200 and `{recordId}`. Existing tie: 409.
- `DELETE`: remove a tie, returning 200 and `{recordId}`. Missing tie: 404.

POST/DELETE bodies are one of:

```json
{"kind":"action","actionRef":"<64 lower-case hex characters>#0","basis":"Evidence or reason for this decision"}
```

```json
{"kind":"proposal","proposalSource":"group/intersect/cycle/2025-cardano-budget","proposalId":"<source proposal id>","basis":"Evidence or reason for this decision"}
```

`basis` is mandatory, nonblank and at most 20,000 characters, including on removal.
It is preserved as written. The published tie basis is always `lido_nation`
("a person at Lido Nation"); free text is private. Unknown keys are stripped per
the backend validation convention. Action indexes are int4-bounded, matching the
public profile reader. References may precede local indexing, as existing
catalogue ties can; this API does not claim to verify a chain action or proposal.
It does not overwrite an existing metadata/public-record tie to change its basis:
remove it explicitly with a reason before creating a replacement.

## Atomicity and privacy

`EntityReviewWriter.decide` opens the transaction, locks the entity, calls the
state change, appends the existing `EntityRecordsRepository` entry signed
`Lido Nation`, then inserts `entity_review_audit`. Only after all succeed does it
commit. Competing changes serialize on that entity; retries cannot create two
successful decisions for an already-created/removed tie. No decision is recorded
for a failed state change.

Audit rows contain the canonical reviewer stake address, network, entity,
decision, reason, target details, public Record id and timestamp. The free-text
basis is stored once, as `reason`; `details` names only the target. They are
append-only, using the existing database trigger function. No public controller
returns an audit row, evidence or reviewer identity. Public Record changes are
fixed labels, added to the existing public allow-list; reviewer text is never
interpolated there.

Apply `1796421000000-EntityReviewAudit` after the registry migration before serving
this code. Normal backend migration orchestration runs it. Roll back application
code before `down`; down removes only the private audit table, not existing ties
or immutable public Records. No new runtime secret or Helm value is required.

## Verification

- Contract unit tests cover bounded targets, required reasons, stripped identity
  fields and unchanged evidence text.
- Policy unit tests cover the shipped mainnet list, canonical spelling, empty
  test lists, unknown/wrong networks, script/payment addresses and bad config.
- `backend/test/entity-review.e2e-spec.ts` uses real JWT verification, the real
  Passport strategy (signature lookup fixture), the real review module and real
  isolated PostgreSQL migrations/transactions. It proves all three routes deny
  visitor/account/manager/invalid sessions, next-request removal, canonical
  spelling, input rejection, both tie kinds, attribution/audit privacy, duplicate
  and missing operations, concurrent creation, network isolation and up/down.
  A trigger forcing the final audit insert to fail proves both the state change
  and Record insertion roll back.
- Use a disposable database via `ENTITIES_TEST_DATABASE_URL` (or
  `QUOTA_TEST_DB_URL`): `pnpm --dir backend exec vitest run --config
  test/vitest-e2e.config.mts test/entity-review.e2e-spec.ts --maxWorkers=2`.
  Unit/SQL tests use `pnpm --dir backend test --maxWorkers=6`.
- Production typecheck/build and migration from an empty disposable database were
  also exercised. No live credentials, chain writes or deployed databases used.

## Human rollout

1. Populate preview with approved test addresses if reviewer access there is
   needed; build/deploy that revision. Empty lists deliberately remain closed.
2. Follow the normal release's manual `app-preview` job; after promotion to main,
   the manual `production` job. No manual jobs were triggered here. The unrelated
   optional `weblate_screenshots` job is not required for this backend-only change.
3. Smoke-check a listed account and an unlisted/manager account, a tie and its
   public Record, then remove the fixture tie with a reason. Verify private audit
   rows only through authorized database access. Do not use a real action for a
   synthetic test. A later reviewer-list removal needs a full backend rollout.
