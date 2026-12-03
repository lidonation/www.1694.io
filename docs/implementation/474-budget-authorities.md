# Budget authority integration

Target: `release/2.0.0`. This is a Draft integration, not production acceptance.
Supersedes the operational guidance in [359-budget-discussion.md](359-budget-discussion.md).
The session producer is reused from [360-server-govtool.md](360-server-govtool.md).

## Contract and registration

`GovtoolModule` provides `BUDGET_SESSION_CONTEXT` through the real encrypted exchange.
Its adapter calls `resolve(session, false)`: independent key proof, current local
DRep registration and stake/DRep binding are checked every request and again inside
the registry lock. It does not refresh, clean expired rows or rewrite encrypted
state. Refresh remains the explicit GovTool session/status flow. An expired GovTool
credential requires that flow before another write; the browser never gets the token.
Unclaimed holders can comment; only a currently owned DRep can answer/change/withdraw.
The ordinary cookie guard still returns 401 for a missing/invalid/expired site session.

`ActionsProposalsModule` registers `LocalBudgetPollRegistry` as `BUDGET_POLL_REGISTRY`.
It stores the current proposal/poll relation, poll-open flag and complete **active**
own-response set. DRep keys use `budgetDrepKey`, including hex/legacy/CIP-129 aliases.
Change/delete ignore caller response IDs and select only the session's local response.
No rejected local check reads GovTool or changes session/registry/receipt state.
Missing/unavailable authority is 503 (private eligibility returns `unavailable`), not
an inferred permission. Bad relation is 400; holder poll, mismatch, closed poll/cycle
and non-own change/delete are 403. Upstream refusal statuses remain 400/401/403.
Those remote errors necessarily follow a relay call; they are not local refusals.

## Production blockers: storage is not authority

There is intentionally **no** `BUDGET_REGISTRY_AUTHORITY` implementation registered.
An in-memory flag, local receipt, refreshed-at field or TTL cannot prove that a
GovTool writer elsewhere has not changed/deleted a response or closed a poll.
Accordingly production writes stay unavailable even when the SQL tables exist.

The missing source must provide `withCurrent(proposalId, callback)` using **local-only**
coordination. Its revision identifies a complete synchronized set, and its fence must
exclude external writes and closure through the entire callback, SQL commit and intent
cleanup. It must invalidate uncertain state before releasing a failed/crashed source
operation. Do not implement this by fetching GovTool when a write arrives: that breaks
the zero-read refusal contract. A verified upstream change protocol/cooperating writers
are required. None was established against the deployed service in this run.

A trusted producer, under that same fence, populates or replaces the complete active
set with `LocalBudgetPollRegistry.replace`. No HTTP population endpoint or operator
"trust this cache" switch exists. External changes require synchronization *before*
another callback is allowed; revision mismatch or explicit invalidation refuses locally.
Missing and uncertain rows do not become authoritative with age. Replacements delete
old registry responses and receipts rather than retaining withdrawal history. Without
producer-verified per-response revisions, even unchanged-choice external replacements
invalidate old power receipts: a same-choice external update might have sampled new power.
This deliberately reports unknowns rather than guessing current or historical power.
A production optimization preserving those receipts needs that verified provenance first.

`BUDGET_CYCLE_CONTEXT` and `BUDGET_SNAPSHOT_READER` are still absent on the target.
Their owners are #369 and #373; this work does not recreate their producers. The cycle
contract requires authoritative local reads, including serialized rechecks. Until they
exist, writes fail closed and public closed/unavailable-cycle reads are `pending` with
responder counts and no powers/shares. Existing final-reader consumers require state
`final`, matching proposal/poll IDs and a named snapshot. Registering and integration-testing
an actual immutable final reader remains blocked, not fulfilled by injected tests.

## Transactions, ambiguity and recovery

Poll operations and complete replacements take a transaction advisory lock for the
proposal, shared across processes. Own-response uniqueness is enforced in SQL.
Immediately **after all local refusal checks** and before the remote call, a separate
connection commits one `budget_poll_registry_intent` row containing only the proposal ID.
The remote response, own-response registry, exact response-time weight receipt and the
intent's removal then commit together locally. No response ID,
choice, body, credential, deleted response copy or withdrawal history is stored in the intent.
The pool must allow at least two connections per active operation: the committed intent
cannot share the still-open transaction. Bound concurrency to the available pool.

A timeout, unavailable or 5xx upstream, malformed remote success, local persistence failure
or process death leaves the intent. A definitive upstream refusal (400/401/403/404) applied
nothing, so the intent is cleared before that refusal is returned. Subsequent requests refuse locally instead of blindly replaying.
Read private eligibility; `unavailable` means do **not** retry a mutation. The missing
production source must reconcile the full current upstream set under its fence, then
publish `replace`; that atomically clears the intent, prunes deleted responses and leaves
unrecoverable powers explicitly unknown. For ambiguous comments, inspect the upstream
comment result before any retry; the registry retains no comment copy. Automatic
eligibility-triggered production reconciliation cannot be wired without that source.
Never clear an intent manually just to make a retry succeed.

A source fence is also required for public live receipt reuse. The tally only joins
receipts when its complete active response set matches the current local registry.
Unavailable/mismatched registry means explicit unknown powers, not stale receipts.
Response-time power comes only from the local dreps table, is an exact ADA decimal,
and a missing current value refuses a new/change write rather than sending zero.
All upstream pages are read; counts/powers share one active set. Retained withdrawn
records are returned marked `withdrawn`, with no power/share and are not counted.
Deleted records and their receipts are pruned. Public results revalidate; private
eligibility remains uncached. A final snapshot is never replaced with live power.

## Migrations and rollback

Before startup apply, in order, the existing `1796156001000-BudgetResponseWeights`,
`1796161000000-GovtoolSessions` and new `1796166000000-BudgetPollRegistry` migrations
using the normal backend migration workflow. The full-app acceptance database runs
all migrations, including these. The registry migration has a tested `down()`.
No new environment variable or enable-writes flag is introduced here. The dedicated
session encryption secret is owned by #360; follow its provisioning/rollback runbook.

On rollback stop new requests and roll back application code **before** migration down.
Do not drop an unresolved intent as recovery: first reconcile upstream, since its write
may already have succeeded. Down removes registry state; a later up needs authoritative
repopulation, never a restored cache. Do not alter shared databases during local testing.

## Verification and release gates

See the MR Verification section for the exact integrated head, commands and final counts.
Test services are disposable PostgreSQL 17 (`web_db` plus isolated fixture schemas) and
Redis, on loopback only; Node 26.13.1 and pnpm 12.21.0. No live wallet, Preview, production
or external GovTool service is used. SQL registry tests use a deterministic fenced-source
fixture, not evidence that the upstream synchronization protocol exists.

The two carried claim failures were diagnosed as truncated synchronous CBOR encoding.
The signer fixture and verifier now finish encoding asynchronously; real message proofs,
static/expired/replayed/mismatched refusals and SQL claims are exercised without weakening
signature checks. The old all-comment claim e2e file is replaced with five current whole-app
HTTP/SQL/key-proof cases. TypeORM dynamically requires files outside Vitest's transform;
`test/typeorm-loader.ts` registers the existing TypeScript/path loaders, and the health
case closes its app. Full-app tests use actual local PostgreSQL/Redis, not mocked services.

Required commands (with the disposable database fixture URLs and service variables set):

```sh
cd backend
pnpm exec prettier --check 'src/**/*.ts' 'test/**/*.ts'
pnpm lint
pnpm typecheck
pnpm build:prod
pnpm test --maxWorkers=6
pnpm test:e2e --maxWorkers=6
```

Run the frontend's format, lint, typecheck, complete tests and production build because
this integration includes its already-reviewed #359/#360 prerequisites.
No remote CI is triggered, retried or watched manually; its status is not checked.
Manual jobs remain untouched: `app-preview`, `production`, optional `weblate_screenshots`.
They are not instructions or authorization to deploy this Draft.
Real wallet/session/storage/browser and deployed GovTool PUT/DELETE/withdrawal/Markdown
acceptance remains with #360/#390 and downstream UI #385–#388. Darlington confirms the
deployed service through his existing report; no external communication is performed.
No Ready, issue-status change, merge, Preview or production deployment is authorized.

## Budget image publication (#475)

[Budget upload provenance](475-budget-comment-uploads.md) adds an independent comment
attempt fence and verified receipt recovery. Poll-registry replacement does not release
an ambiguous comment attempt. The authoritative source must reconcile that exact
publication before permitting a retry; file reconciliation alone never clears the poll
intent. The upload purpose has no production release provider and remains disabled.
