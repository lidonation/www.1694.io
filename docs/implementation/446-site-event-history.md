# #446 — durable site-event history

Started: 2026-11-29T22:15:49Z. Target: release/2.0.0.

## Requirements and locked contract

- R1: Both production claim writers commit profile, signatures and one durable claim event together; retries do not duplicate and failed writes leave no claim.
- R2: Site claims have stable identity, actor attribution, database occurrence time, source and no chain transaction; local profile edits never become chain metadata events.
- R3: Historical import accepts only explicitly dated, successful audit records; restart is idempotent and conflicting evidence fails closed.
- R4: Notes retain their publication date and existing audience/deletion rules before counts and paging. No private-note diagnostics are published.
- R5: Publish recovery checkpoints and a retained-evidence inventory for mainnet and Preview; unknown or irrecoverable intervals block completeness and require Darlington's go-live review.

`drep_site_event` is independent of the chain ledger: `event_key` unique,
`event_type=profile_claim`, `profile_id`, `drep_id`, `actor_signature_id`, `actor_stake_key`, `controller_id`,
`occurred_at`, `source` (claim_writer/audit_recovery), `evidence_ref`, `recorded_at`.
No FK cascade: deleting a session/signature/profile must not erase historical claim
records. Actor IDs/evidence references are internal, not Timeline payloads.
Claims are retained indefinitely pending an explicit retention/privacy policy;
no signature bytes or note contents are stored in events or recovery checkpoints.

A profile's first successful claim transition creates `profile-claim:<profile_id>`.
The event's `drep_id` is the DRep's `dreps.drep_id` (chain form) when the DRep is
indexed, else the submitted ID, so a CIP-105 claim appears on the CIP-129 Timeline.
An incomplete proof or another owner's claim throws `SiteClaimRejectedError`; the
queue turns it into Bull's `UnrecoverableError` so permanent rejections are not
retried, while transient database failures still retry. A newly inserted claim
signature records `lastSignedIn`, as the queue writer did before #446, so delegate
notifications are not skipped for new auto-claims.
Existing links without dated evidence are returned on retry, never backdated or
relabelled as a new claim. Shared writer code is mirrored between independent
backend/queue images and equality-tested. A transaction-scoped advisory lock
serializes these low-volume claim transitions, including concurrent API/queue
retries; all signatures must succeed before the event commits.

## Sources consulted

Ticket #446 and all notes, linked #330/#313/#447 and their available context;
AGENTS.md, CLAUDE.md, README and package READMEs, CONTRIBUTING.md,
.opencodereview configuration, release stack decisions, Timeline/claim/note
implementation notes and production sources, migrations, tests and CI.
`.claude/docs/project-constitution.md`, `.claude/docs/specs` and the GitNexus
skill paths mentioned by CLAUDE.md are absent in this checkout. This ticket and
this locked contract supply the implementation specification. No adjacent project
specification was supplied in the isolated checkout. No frontend change planned.

## Decisions / blockers

Use release/2.0.0 as explicitly required. Chain history and aggregate coverage
sign-off belong to #445/#447; this work must not claim either is complete.
Historical application databases, backups and audit archives are not supplied.
No deployment, production query, migration or recovery is authorized by this MR.
Both-network inventory/reconciliation remains blocked until approved evidence is
available. Current profile links, created/updated timestamps and login signatures
are not historical claim proof. Retain the since-first-registration requirement.

The actor stake address and controller ID are immutable internal snapshots, so
signature/session deletion does not make historical attribution depend on a
removed row. DRep aliases use the installed Cardano SDK, preserve distinct
controller/profile identities, and allow one controller to claim multiple profiles.

## Verification and review

Node 26.13.1 and pnpm 12.21.0; isolated local PostgreSQL 17 on port 55446.
Six test workers for package suites, four for HTTP suites; each SQL fixture uses
its own connection-local tables or random private schema. Claim/recovery helpers
use parameterized SQL and a shared transaction lock. Two simultaneous independent
connections are tested; one profile and event survive. Failed event insertion
rolls back profile and signature writes. CIP-105/CIP-129 identity and multiple
profiles controlled by one signer have dedicated regression tests. Actor snapshot
retention is tested after profile/signature removal. No existing test is skipped,
weakened or removed. Original API writer regression tests failed before wiring
`createClaim`; focused writer/recovery/HTTP tests then passed.

Complete backend unit/SQL, queue unit/SQL, frontend unit, type, lint, format and
build checks are recorded in the MR. Inherited lint warnings remain. Four isolated
HTTP suites pass, including production API claim -> Timeline, original occurrence
time/null chain reference and private/deleted-note count/coverage isolation.
A metadata edit without a chain transaction cannot become chain-origin activity.
Full backend E2E remains blocked by two reproduced baseline failures: the entirely
commented `drep-claim.e2e-spec.ts` has no test suite, and `app.e2e-spec.ts` times out
bootstrapping production DB/Redis configuration. Both fail on an untouched archive
of release/2.0.0 (73cecf69); neither is attributed to this feature.

GitNexus impact: API writer has one direct caller, the create controller, LOW;
queue class has one direct app-module import and main bootstrap transitively,
LOW. `timelineRecordSql` is absent from the remote index; local text review finds
only `loadDRepTimeline`, with both count and payload queries exercised by HTTP
checks. Remote `detect_changes` observes its own checkout, not this isolated
clone: its zero result is not evidence of local safety. Local diff review covers
all changed files; no remote/model reviewer is launched. OCR delegation rules and
append-only migrations apply. The migration adds only new tables/indexes, never
locks or rewrites a large existing table.

Historical recovery CLI is exercised only with synthetic local evidence. A
successful local import/replay is not a mainnet or Preview receipt. Public
completeness/freshness is unchanged and remains blocked under #447. No remote CI
watch, manual job, deployment, issue comment, issue-status change or merge.

Final local counts: backend 906 tests; queue 184 tests; frontend 2,088 tests;
four PostgreSQL/HTTP suites 60 tests. All package type/lint/format/build checks
pass on Node 26.13.1 (lint warnings: backend 1,041; queue 574; frontend 113).
New SQL tests accept the existing CI disposable `QUOTA_TEST_DB_URL` as well as
local test URL variables, without changing CI or weakening tests. Auto-claim's
old stake-only precheck was removed: exact claim identity/retry decisions now
belong to the shared atomic writer; failures propagate to Bull for retry.
Synthetic CLI import and exact replay produced one row and a blocked checkpoint.
Inline review: 19 changed files reviewed, including OCR-excluded READMEs and test
files, OCR 1.13.13. No unresolved code findings; release/evidence blockers remain.
