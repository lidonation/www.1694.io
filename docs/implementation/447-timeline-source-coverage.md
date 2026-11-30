# Timeline coverage (#447)

Started 2026-11-30T09:26:34Z. Base/target release/2.0.0.

## Requirements and locked contract

- R1: Persistent per-network, event-source, canonical target and whole-history range evidence, source revisions, first/last canonical points, backfill and reconciliation provenance.
- R2: Repeatable identity/count verification rejects gaps, duplicates, unfinished pages, unplaced/provenance failures; successful work and its marker commit together.
- R3: Regressions, source changes and rollbacks revoke evidence; repair must reconcile again.
- R4: Additive typed event coverage separate from descriptive detail and reader-specific note activity; no restricted/deleted note diagnostics.
- R5: Freshness from the weakest required verified source only, unknown remains null; stale >24h or >=2 epochs. No worker/request clock substitution.
- R6: Both-network authoritative receipts, tested revisions and commands; missing historical evidence blocks release and needs Darlington's review.

Sources: #447 body/all notes/links; linked #444–446, #329/#330/#337 bodies and comments; !700/!702 descriptions/discussions; checked-in AGENTS/CLAUDE/CONTRIBUTING/README, package READMEs, spec 07, implementation 321/329/444/445/446/448/449, migrations, Timeline SQL, vote freshness, writer/recovery and stake-boundary patterns, CI. No .claude constitution/spec or .spec exists in the isolated checkout/parent. Ticket plus this contract provides the scoped specification. Remote GitNexus does not resolve loadDRepTimeline and cannot inspect this private checkout; local caller and diff review are required.

## Scope and evidence gates

No replacement of the completeness requirement or Details missing copy. No deploy, merge, source repair on live systems, or claim that a worker/import succeeded therefore history is complete. #444's exporter, #445's canonical historical source, and #446's reviewed archives remain separate prerequisites. Public source coverage cannot include reader-specific note counts or diagnostics. Until a privacy-safe historical note-publication verifier is available, its required receipt is absent and aggregate coverage remains unknown. The CLI does not accept note records or manufacture that receipt.

## Implementation and consumer rules

`timeline_source_coverage` is private operator evidence, keyed by network, target
and event kind. It retains earliest/through epoch, slot, hash and time, range
basis, backfill state, source revision/archive hash, reviewed approval reference,
sorted-identity/fact hash, count, source-success time, reconciliation time/run UUID,
revocation time and a bounded failure category. Absence is unknown, not zero.
There is no public receipt or diagnostic endpoint.

`backend/scripts/verify-timeline-coverage.ts` compares reviewed normalized source
exports with actual database records in a repeatable-read transaction. Profile
claims use their stable event key and historical occurrence/source/evidence and actor-provenance facts.
Votes compare transaction/proposal/transaction-index identities, choice, epoch,
slot and timestamp, including replaced votes, and reject unplaced/orphan/unproved
records. Stake coverage requires every boundary and predecessor, complete member
counts and control totals, and compares boundary provenance, all members and
all derived events. Independent authoritative exports, not a copy of the database
under test, must supply the expected facts and counts.

The command is a trusted operator verification boundary, like the existing
site-event recovery command, not an HTTP endpoint or a second indexer. It does
not fetch providers, bypass quota admission, perform historical repair, or prove
that an arbitrary archive contains the whole promised history. `approvalRef`,
`sourceRevision`, `sourceSha256` and the first-registration/earliest-delegation
scope must be independently reviewed against the retained authoritative source.
A filled-in string is not an approval. The source archive hash is attested by
that review; this command hashes the normalized compared facts separately.
Canonical certificate positions and privacy-safe historical note evidence are
not available from the current prerequisites. Those source adapters return
`blocked` and cannot write verified receipts. No chain coverage is inferred from
the watcher's compressed ordinal, a vote-success marker or an HTTP response.

Source records and successful markers are read/committed under SHARE locks on the
public chain/vote/claim/stake/gap and alias/proposal-identity tables. Lock acquisition is bounded to 5 seconds,
individual statements to 30 seconds, manifest files to 32 MiB, normalized exports
to 100,000 records and ranges to 10,000 epochs. Larger ranges need an explicit
streaming/partitioned proof contract, not truncated manifests or false completion.
Alias and proposal identity changes revoke receipts too; descriptive metadata-only
updates do not. Source reads return at most 100,001 records, so over-limit inputs fail comparison.
A committed source INSERT/UPDATE/DELETE/TRUNCATE revokes verified receipts in the
same transaction. This first implementation invalidates all public-source receipts
conservatively; it can underclaim during ingestion but cannot preserve stale proof.
Repeat reconciliation after repair. Old source-success times, a shortened earliest
boundary, or regressed through slots/epochs cannot advance a receipt. Interrupted
transactions do not publish partial success. Database errors propagate with no
new success; CLI failures return nonzero and print only a failure category
(manifest field paths and validation codes, a database/filesystem error code, or
this command's own message), never manifest values or SQL detail.

Note mutations deliberately do not drive public invalidation, receipt counts,
status or timing. The missing historical note verifier is a release blocker;
adding one must prove historical publication/retention independently of reader
identity and must not reveal private/deleted note activity through aggregates.
The existing live note audience/soft-delete filtering remains unchanged.

The API reads receipts and returned events in one SQL snapshot, using only the
explicit `CARDANO_NETWORK` (`preview` or `mainnet`, declared in
`backend/.env.example`). Missing or wrong network configuration yields unknown.
A target keeps one receipt per source across legacy/canonical aliases: a
successful reconciliation replaces sibling-alias receipts, and regression checks
compare against every alias.
The coverage start uses the public first registration, across registration periods,
or earliest known automatic-option delegation, never an audience-dependent first
note. Duplicate alias evidence or a through epoch beyond the recorded tip fails
closed. Full DReps require every source kind; automatic options require delegation,
undelegation and stake changes with the earliest-delegation range basis.

`coverage` is additive and independent of the existing page `completeness`
(stake-change availability and timestamp-unplaced votes). It contains only state,
from/through epoch, weakest-source update time and nullable stale flag, with no
source statuses, identities, counts or failure reasons. `complete` means the
explicitly bounded interval through `throughEpoch`, not unbounded present-day
history. #329/#330 may make the Details missing event-completeness claim only
when this interval covers the displayed claimed range. Optional missing titles,
descriptions and previews neither establish nor revoke event coverage. No warning
copy has been changed. If any required evidence is absent, `updatedAt`/`epoch`
remain null and `freshnessReason` stays `timeline_sync_marker_unavailable`; retain
“time of last update not available”. Freshness is the minimum source success time
and epoch, never reconciliation/request time. Stale is strictly >24h or >=2 epochs
behind. The request clock is used only for age/future-time validation.

## Both-network receipts and source revisions

| Network | Authoritative reconciliation receipt                                                        | Earliest proof | Outstanding range                                                                        | Acceptance |
| ------- | ------------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------- | ---------- |
| Mainnet | Not run: authoritative exports/approved archives and a live DB connection were not supplied | Unknown        | Since first registration, all registration periods; earliest automatic-option delegation | Blocked    |
| Preview | Not run: authoritative exports/approved archives and a live DB connection were not supplied | Unknown        | Same full-history requirement                                                            | Blocked    |

Prerequisite evidence is the checked-in #444/#445/#446 implementation record at
release baseline `ea2a30c44a76ac01de42c92d62b7057d6a421e6e`. #445 records an upstream
indexer audit at `2dc8433d`; that is not a newly tested live revision in this run.
No live source revision, deployed revision, authoritative first boundary or
irrecoverable interval has been established here. Darlington must review any
irrecoverable interval before go-live; no relabelling or shortening passes R6.
Rollback mutations in this database revoke evidence immediately. Autonomous
canonical rollback notifications, same-epoch fork/ancestry verification and replay
remain blocked with #445's canonical-source integration; a chain tip epoch alone
is not such proof. Do not enable live completeness before that gate is implemented.

Actual CLI end-to-end checks used separate disposable schemas for `preview` and
`mainnet`, `isolated-cli-fixture-v2`, one synthetic claim each. Both returned verified
with identity digest `f330a5a62f9b82499a310b90b5d7743f1d4fc30b618bbcb4897ee7124c2edcd8`.
Deleting that required record made both commands return exit 1 and
`reconciliation_failed`. These are tooling receipts, NOT network receipts.

## Runbook

After review of complete independent exports, run once per network/source/target
against the matching approved database. Do not run during unapproved production
repair. The command reads source tables and writes/revokes coverage evidence, and
can briefly block ingestion. Install from the pinned package lockfile first.

```sh
pnpm --dir backend install --frozen-lockfile
CARDANO_NETWORK=preview pnpm --dir backend exec ts-node \
  scripts/verify-timeline-coverage.ts /approved/preview-source-manifest.json
CARDANO_NETWORK=mainnet pnpm --dir backend exec ts-node \
  scripts/verify-timeline-coverage.ts /approved/mainnet-source-manifest.json
```

Supply `TIMELINE_COVERAGE_DATABASE_URL` securely for each command. A manifest is a
strict version-1 object: `network`, `drepId`, `source`, `from` and `through`
(each `{epoch,slot,hash,time}`, slot a decimal string), `rangeBasis`,
`sourceRevision`, `sourceSha256`, `approvalRef`, `backfillState: "complete"`,
`pagesComplete: true`, `unresolvedFailures: []`, `successfulAt`, `expectedCount`
and `records: [{identity,fact}]`. Timestamps are ISO-8601; hashes are lowercase
64-character hex. `successfulAt` is the successful authoritative-source time,
not this command's clock. See the retained SQL test's manifest for an executable
synthetic example; never use that example as live approval.

Facts are flat JSON scalars. Profile-claim facts are `profileId`, `drepId`,
`occurredAt` (UTC, six fractional digits), `source`, `evidenceRef`, `actorSignatureId`, `actorStakeKey`, `controllerId`. Vote identities
are `tx_hash:proposal_id:tx_index`; facts are `proposalId`, lowercase `vote`,
`epoch`, decimal-string `slot`, numeric `txIndex`, and UTC `occurredAt`. Stake
identities are `boundary:epoch`, `member:epoch:stake_address`, and
`change:epoch:stake_address`; their facts are defined in the source projections in
`timeline-reconciliation.ts`. Boundary records include the predecessor and
source revision; member records include exact string amounts and continuity.
Do not include note records: that adapter is blocked and never certifies them.

Before rollout: review this additive migration, apply it before readers/commands,
complete canonical-source and historical-note adapters with regression tests,
review both-network archives/export revisions and full-history scopes, reconcile
all sources, remove a required event in an isolated copy and confirm failure,
repair/reconcile, test rollback/fork revocation, then obtain Darlington's historical
interval review. The migration down path deletes evidence and triggers; export
operator receipts before any approved rollback. Never roll it back under a reader
that still requires the table. Existing manual release jobs are `app-preview`
and `production`; they were not triggered here. No new secret or live worker is
installed by this change.

## Local verification and review

Node 26.13.1, pnpm 12.21.0, isolated PostgreSQL 17. Test runners capped at six
concurrent workers. Backend 983 tests, queue 223 tests, frontend 2,136 tests pass;
all package types/lint/builds pass, frontend format and changed backend formatting
pass. Repository lint has inherited warnings; changed production/coverage test
files have zero warnings. Frontend production build generated 112 static pages.
A combined verification shell reached its timeout while the already-started build
continued; its final build output was inspected to completion, not reported from
the timeout alone.

Full backend E2E: 81 tests pass in five executable suites, including 34 Timeline
HTTP tests and the large-history performance check. The command still fails on
the unchanged all-commented `drep-claim.e2e-spec.ts` and unconfigured full AppModule
DB/Redis startup timeout. Queue AppModule E2E has the same startup timeout. All
three failures reproduced from an untouched archive of the release baseline
above. No tests were disabled or weakened, no production service was started,
and remote CI is not checked or watched.

Inline adversarial review uses OCR 1.13.13 file selection/rules and reviews every
changed file, including its default-excluded tests/fixtures/docs. Review fixes:
bounded lock/statement time and source reads, no nested comparator ternaries,
full first-boundary/through-range regression checks, source-gap/orphan-vote
rejection and private-note-independent coverage tests. No source-network
acceptance or inherited infrastructure gate is waived. Keep the MR Draft and
leave #447 unchanged until these blockers are resolved.

Reader and verifier alias resolution share `timeline-aliases.ts`; reconciliation
cannot silently use a different legacy/canonical target set from the API.
