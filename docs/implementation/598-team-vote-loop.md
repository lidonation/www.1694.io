# Native team vote backend loop (#598, #653)

Follow-up to !1082. This slice is backend-only and native-script-only. It reuses
team membership/drafts, the native builder/collector, canonical survey selection,
and the existing sponsored-input reservation table and lock. Individual role
voting and self-pay are unchanged. Plutus build/sign requests explicitly refuse.

## API contract

All routes require the existing authenticated cookie session. Never send a
subject, script, transaction body, funding inputs or authority snapshot in a build
request. `credential` is the canonical DRep id or tagged CIP-129 committee **cold**
credential; committee hot authority is resolved afresh from the trusted gateway.

- `GET /voting-center/teams/:credential`: member-only identity, own roles, hot
  credential and stable read-only reason/date.
- Existing signer challenge/join, invitation and draft routes now also serve
  committee cold-credential teams. Existing proof formats are unchanged.
- `POST /voting-center/teams/:credential/drafts/:action/signing`:
  `{revision, includeSurvey, namedSigners}`. Defaults: survey included, no named
  keys. A pinned/platform survey requires enough named keys to satisfy the native
  script; every named key must subsequently sign. The server publishes the exact
  approved rationale as CIP-100 JSON, hashes the published bytes and resolves the
  survey/action. Only an approved current draft builds. Returns `{txId,expiresSlot}`.
- `GET .../signing/:txId`: member-only progress, expiry and unsigned transaction
  while collecting; never stored signatures or a platform witness. Lifecycle:
  collecting → ready → pending → submitted → confirmed; expired, discarded or
  rejected are distinct outcomes. `ready` is computed, not a stored state.
- `POST .../signing/:txId/witnesses`: `{witness}`; a verified, current signer
  uploads one vkey witness. Wrong body, wrong role, nonmember, unnamed signer,
  expired transaction and closed action refuse.
- `POST .../signing/:txId/submit`: a current signer explicitly sends a complete
  transaction. Every transaction is independent; a half-signed sibling does not
  hold up another vote. The consumer calls this after witness progress is ready.
  There is no client-supplied signed transaction and no public platform signature.

Build/witness/submit re-resolve eligibility under the team lock. Submission also
rechecks the approved revision, current approvers, current slot, open action,
funding UTxOs, platform key and sponsored quota. The pending state commits before
network submission. Concurrent/repeated calls do not submit twice. A timeout or
unrecognized provider reply remains pending; status reconciles the known hash.
A provider 404 becomes expired only after TTL plus the existing 120-slot grace;
transport failures never imply expiry. A crash between pending and send may wait
until expiry/rebuild rather than risk sending twice. Confirmation marks the draft
Voted and records history. A confirmed draft can be edited with explicit reset.

## Committee reconciliation

The cold identity and explicit drafter/approver grants survive hot rotation. Only
previously proved keys still present in the new script retain signer authority;
new keys must join. Collecting old-hot transactions are discarded and their
unsent reservations released in the same database transaction. Draft content and
approvals survive, but builds still recheck current approval eligibility.
Term-expired, resigned, removed and no-hot members retain read-only history with a
stable observation date. Pending/submitted transactions cannot be revoked and
remain tracked through confirmation/expiry; no new submission is authorized by
stale hot authority. Preview and Preprod remain separate database identities.

## Rollout and rollback

Apply `1797000400000-TeamVoteLifecycle` after the existing team, signing and fee
migrations, before serving this code. It widens signing/history states, retains
former signers as read-only members, records cold-to-hot/read-only state and adds
an atomic discarded-reservation release trigger using the shared fee lock.
No new environment variables: the existing gateway, IPFS and
`VOTING_CENTER_PLATFORM_PAYMENT_KEY` configuration is required.

Stop team writes before rolling the application back: the old code does not
understand Voted/pending/submitted states. Migration down deliberately refuses
when incompatible lifecycle/history rows or empty-role memberships exist; do not
truncate evidence to force it. Use a forward repair after the lifecycle is used.
Manual release job: `app-preview`, followed by the acceptance below. No deployment
or production job was triggered by this implementation. Remote CI is not checked.

## Local acceptance

`TEAM_TEST_DB_URL=<disposable PostgreSQL> pnpm test src/voting-center/team --maxWorkers=2`

`team-vote.sql.spec.ts` exercises real migrations, PostgreSQL locks, signer proof
verification and Cardano signatures; only chain/gateway/IPFS are fixtures. It covers
both DRep and committee 2-of-3 journeys, competing builds, independent ballot
transactions, incomplete/unauthorized submission, exactly-once send attempts,
confirmed state, half-signed expiry/rebuild, rotation, read-only dates/privacy,
lost approvals, spent funding, closed actions, uncertain send/reconciliation,
atomic reservation release on editing, pinned survey selection, named signers and
hashing the actual published approved rationale bytes. Controller tests cover
session forwarding and rejection of forged build authority fields. These are not
HTTP/browser or live-chain acceptance claims.

## Live Preview acceptance — still required

No live vote is claimed by this MR. The new routes and migration must first be
available on an explicitly approved Preview deployment. The test-wallet grant
alone does not establish control of an active committee member's cold credential
or a currently authorized native hot script; those fixtures must be identified
before attempting committee transactions. Do not rotate a shared committee member
or register a new governance fixture implicitly. No mainnet transactions.

1. Record deployed commit, Preview genesis/network, cold/DRep credential, current
   hot script/hash, two independently controlled signer keys, action and funded
   sponsorship address. Never record private keys, mnemonics or session cookies.
2. Join through challenge/proof APIs; save/request/approve through draft APIs.
   Build two approved actions through the build endpoint, recording rationale
   bytes/hash, survey reference, transaction hashes and disjoint reserved inputs.
3. Sign one transaction with two distinct keys and the other with only one.
   Submit the complete transaction through the API. Record its on-chain hash,
   indexed vote and survey response. The incomplete transaction must stay unsent.
4. Exercise natural TTL expiry on the half-signed transaction; verify upload/send
   refusal and rebuild from the retained approved draft. Do not change production
   TTL just to shorten the test.
5. On a dedicated, authorized committee fixture, rotate hot authority while
   collecting. Confirm old witnesses cannot send, the old transaction is discarded,
   explicit roles/drafts remain and new keys need proofs. Record both chain events.
6. Confirm status through the API and retain the evidence with commit/network/time.

Until these records exist, local acceptance is complete but the live Preview
acceptance gate remains open. This MR does not complete the Team/Signatures UI,
CLI proof-transaction joining, full membership administration, Plutus evaluation,
DRep note keys or notices.
