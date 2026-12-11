# Site-event recovery and go-live gate (#446)

## Status: blocked — no historical completeness sign-off

This is an operator-only runbook. No step below was run against mainnet or Preview.
A synthetic local test receipt is not a network reconciliation receipt. The
since-first-registration requirement remains unchanged; missing evidence cannot be
replaced with warning copy or a later start date. Darlington must review any
irrecoverable interval before go-live. Aggregate source coverage is owned by #447.

## Retained-evidence inventory (2026-11-29)

| Source | Retained data verified from source code | Mainnet evidence supplied | Preview evidence supplied | Earliest provable coverage / gap |
| --- | --- | --- | --- | --- |
| `drep` + `signature` | Current profile and claim links; profile creation and last sign-in are not claim completion dates | None | None | Unknown; all pre-rollout claims need dated completion evidence |
| Existing `drep_timeline_event.profile_claim` | Fixture/query support; no audited producer or provenance contract | None | None | Unverified, excluded from the reader until imported from reviewed evidence |
| Application/audit records | API and queue write paths audited; ordinary error/job logs are not proof of a committed operation | No archive or retention receipt | No archive or retention receipt | Unknown; failed/attempt logs inadmissible |
| Database backups / WAL / provider log archives | No snapshot, archive catalog, retention policy or access supplied | Not inspected | Not inspected | Unknown, not claimed irrecoverable without an operator inventory |
| `note` | Insert publishes immediately to everyone/delegators/myself; update preserves createdAt; draft/unknown/deleted excluded from Timeline | No retained database checked | No retained database checked | Existing rows' createdAt is publication time for the current writer; deleted historical content is intentionally not reconstructed |
| New `drep_site_event` | Atomic writer with database clock, immutable claim identity and actor reference | Not deployed | Not deployed | Start is the first successfully committed post-migration claim, not a claimed historical coverage boundary |

Required operator inventory: for each network record archive owner, location
(reference only), retention start/end, source revision/schema, integrity hash,
restore/verification method, and whether successful commit boundaries and actor
identity are provable. Keep raw logs, signatures and private notes out of tickets,
public diagnostics and receipts. An absence of supplied evidence means **unknown**,
not an assertion that no evidence exists.

## Production path audit

| Path | Meaning / event rule |
| --- | --- |
| `DrepController.create` → `DrepService.registerDrep` → `DRepRepository.createClaim` | One shared transaction writes profile, signatures and site claim event |
| `AuthService.checkDRepClaimStatus` → DREP_CLAIM → `DrepClaimWorker.registerDrep` | Same transaction logic; failed auto-registration throws so Bull retries rather than reports completion |
| `AuthController.linkSignaturesToDRep` | Despite its name, only verifies the login-file payload; does not write a claim |
| `SignatureRepository.linkSignaturesToDRepWithTransaction` | Old API helper, now without production callers; not an alternate claim endpoint |
| `DrepService.updateDrepInfo` | Local profile update, strips claim identity/proofs; no specified Timeline event, no `metadata_update` |
| Profile draft/review/hosting/submission in frontend | Browser-local draft/hosting and transaction submission are not confirmed chain metadata; #445 owns confirmation history |
| `NoteRepository.createNote` / `NoteService.updateNoteInfo` | Immediate publication record; edits do not reset creation time; audience changes apply at read time |

No new public activity category is introduced. `profile_claim` and `note` are
site-origin, null chain transaction; chain `metadata_update` remains distinct.
The legacy `getDrepTimelineData` fallback builds a claim-shaped row from profile
creation time, but the public activity route uses `loadDRepTimeline`, not this
fallback; it is not a trustworthy recovery source.

## Deployment order and retention

1. Review and back up the database. Run the additive migration
   `1795991400000-AddSiteEventHistory` through the existing deployment process
   before deploying either new writer or reader. Mixed old writers can still miss
   events, so record the exact cutover interval and do not claim gap-free coverage.
2. Deploy API and queue from the same MR revision. Their claim transaction files
   are equality-tested because they run in separate images. Reconcile any claims
   committed by old workers during rollout from dated evidence, or keep a gap.
3. Events have no cascading FK to sessions/profiles: logout, signature removal and
   profile deletion do not erase claim history. Actor signature ID, stake address and controller ID snapshots are internal;
   no signature bytes or private note contents are copied to event/checkpoint rows.
4. `down()` drops the new tables and is tested, but is destructive after live
   writes. Export/retain the ledger before rollback; use a reviewed forward repair
   rather than silently discarding claim history. Neither migration nor deploy
   was run by this implementation.

## Evidence manifest and import

A human must verify the archived source and approve its immutable SHA-256 and
reference. An arbitrary JSON manifest is **not** independently authenticated
historical evidence. Reject current profile timestamps, row updates, current links,
login time, attempts, inferred dates and rejected/rolled-back claims. Only a dated
record proving a committed claim with actor and profile identity qualifies.

Create a JSON object with `network` (`mainnet` or `preview`), `evidenceSet` (unique
reviewed batch reference), `sourceSha256` (lowercase SHA-256 of the source archive),
`approvalRef` (human approval receipt), and `claims`. Each claim has `profileId`,
`drepId`, `actorSignatureId`, `actorStakeKey`, `controllerId`, `occurredAt` (ISO timestamp with timezone),
`basis: "completed_claim_audit"`, `outcome: "committed"`, and `evidenceRef` (the
exact source record reference, never its private contents). `drepId` is the
DRep's `dreps.drep_id` value (the chain form, CIP-129), not the CIP-105 form a
claim form submits: the Timeline matches site events on that form, and the live
claim writer stores it the same way. `controllerId` keeps the submitted form.
A failed import prints only our own error message or the failing manifest field
paths, never evidence values.

From `backend/`, using credentials for an **explicitly approved target**:

```sh
pnpm exec ts-node scripts/recover-site-events.ts /secure/reviewed-manifest.json
```

Set `SITE_RECOVERY_DATABASE_URL` and `CARDANO_NETWORK` securely; the network must
match the manifest. Up to 10,000 records per batch, committed atomically. Split a
larger archive into separately reviewed stable batches. Each record's key is
`profile-claim:<profileId>`. Identical replay is idempotent. Changed evidence sets,
conflicting timestamps/actors, future/unsupported dates, duplicate keys and wrong
networks fail without committing any part of that batch. Restart by replaying the
same batch; no skipped-event cursor is trusted.

## Checkpoint handoff to #447

`site_event_recovery_checkpoint` holds evidence-set identity, parsed-manifest
SHA-256, network, archive hash, approval reference, last stable event key and
processed count, committed together with the events. `updated_at` is import time,
**not** historical coverage or whole-Timeline freshness. `completeness` is constrained
to `blocked`; an import cannot mark itself complete. This is private operator data,
not an HTTP endpoint. No note identities/counts enter these diagnostics.

Read checkpoint receipts with approved database access:

```sql
SELECT network,evidence_set,manifest_sha256,source_sha256,approval_ref,
       last_event_key,processed,updated_at,completeness
FROM site_event_recovery_checkpoint ORDER BY evidence_set;
```

For each network #447 must compare reviewed source identities/counts and timestamp
boundaries against the imported set and live-writer records, including deliberately
removed records, missing archives and failed batches. Record first registration,
earliest provable event boundary, uncovered intervals and source revisions in the
private reconciliation receipt. A successful import is not proof that an archive
contains every historical claim. Do not query global private-note counts as a
shortcut. Reader-visible note reconciliation must apply the same audience and
soft-deletion predicates before counts, pages and diagnostics.

## Both-network reconciliation receipts

| Network | Receipt | Earliest proven boundary | Interval still unproven | Completeness |
| --- | --- | --- | --- | --- |
| Mainnet | Not run; approved records/archives not supplied | Unknown | First registration through live cutover, pending inventory | Blocked |
| Preview | Not run; approved records/archives not supplied | Unknown | First registration through live cutover, pending inventory | Blocked |

Do not remove Draft or move #446 to In Review until required network evidence and
reconciliation are recorded (and the unrelated full-stack test infrastructure gate
is addressed). Manual jobs `app-preview` and `production` remain human-triggered;
this run has no authority to deploy or run recovery against a live database.
