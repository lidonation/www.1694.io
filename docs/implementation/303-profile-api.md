# #303 profile API implementation

Started at 2026-11-28T05:53:34Z. Target: release/2.0.0.

## Sources and decisions

Read ticket #303 and all 30 system notes, linked issue bodies/notes (#240,
#290, #305, #308, #309, #318, #319, #322, #331, #333, #391), current
AGENTS.md, CLAUDE.md, CONTRIBUTING.md, package READMEs, release stack decisions,
profile spec 06 sections 15–16 and activity spec 07. The referenced
.claude/docs/project-constitution.md and .claude/docs/specs do not exist.
The merged docs/specs are the applicable specification. No adjacent project
instructions were present in this isolated clone. No production data used.

Scope: API plus compatibility consumers, not the redesigned profile/voter pages.
Participation uses lifecycle epochs, never local insertion dates or active_epoch.
A missing registration event means unavailable, not epoch zero. All registration
periods are one record; closed actions during a retirement gap are excluded.
The latest on-chain/local snapshot is authoritative for current delegation;
history is never evidence of current state. Source unavailable distinguishes an
unknown delegation from a known never-delegated address.

## Requirements

- R1: closed-action participation since registration; one action once across aliases.
- R2: numerator/denominator/rate/non-votes share one window; unknown, empty and
  automatic have null figures and reasons; lookup failure is HTTP error.
- R3: explicit current delegation kind, target and provenance; at most one current
  history row, including repeated delegations and automatic targets.
- R4: unknown balance null; known zero retained; typed requests and consumers updated.
- R5: profile share totals and exact previous-epoch voting power; preserve zero,
  omit unknown previous live stake/delegators rather than invent history.
- R6: enacted treasury sums/counts attributed at ratification; unavailable until
  historical vote completeness can be proven (#322).
- R7: authoritative current chain epoch accompanies delegators, including empty lists.

## Data limitations

Proposal votes have a unique (proposal_id,voter) key and overwrite changed votes.
There is no complete vote-at-ratification source or completeness marker. Therefore
R6 numeric totals are blocked; treasury returns null with a reason. No latest-vote
substitution is safe. drep_epoch_stake stores only voting power, not historical
live stake or delegator count; those R5 values are omitted. Existing stake snapshots
are indexed observations, not reconstructed live balances at a past boundary.
No indexer expansion or remote infrastructure changes are part of this MR.

## Contract

backend/src/common/profile-api.types.ts and frontend/types/profile-api.ts define
matching response additions. Participation keeps count names but makes unavailable
figures null and adds rate/reason/window. Profile adds profile_metrics. Current
delegation is explicit; drep_id remains the compatibility target identifier.
Currency units: profile power in ADA, treasury sums (when available) integer lovelace.
The directory's separate six-epoch turnout is unchanged.

Current delegation compares the provider target with history and snapshot rows by
credential (the last 56 hex characters), so a CIP-129 ID from Blockfrost marks the
legacy-ID history row current instead of adding a duplicate. Network totals
(share denominators) and the chain epoch are shared between profile and delegator
views for 60 seconds, with concurrent loads coalesced; incomplete results are not
cached. A DRep or address identity reports delegation status as not applicable.

## Verification and review

Final source rebased onto release/2.0.0 b759cef9 (only conflict: preserve both
changelog entries). Local checks use at most six workers per test command.

- Backend: 639 tests, 56 files, including all disposable PostgreSQL metrics,
  registration-period and voter-history tests; no skips with METRICS_TEST_DATABASE_URL.
- Frontend: 1,239 tests, 144 files, after incorporating the wallet translations.
- Queue: 114 tests, 8 files. No queue implementation changed.
- All three packages: typecheck, lint (zero errors; existing warnings remain),
  build and Prettier checks passed. Frontend build uses the required Webpack mode.
- Activity HTTP/PostgreSQL E2E: 12 passed with ACTIVITY_TEST_DATABASE_URL.
- Real HTTP participation lookup failure: 503, null figure/reason, no DB details.
- Production frontend in local Chromium with synthetic API fixtures: 9 checks
  across 390/768/1440 px (available and unavailable participation; automatic
  current delegation not on the first row; zero balance; no invalid dates).
  These are compatibility checks, not Penpot parity or real-chain acceptance.
- The full legacy backend E2E command is not green: the empty
  test/drep-claim.e2e-spec.ts contains no suite; test/app.e2e-spec.ts expects
  the web_db/Redis app environment. No test was skipped or weakened to hide this.
  The activity suite was rerun separately with its required disposable DB.
- Inline adversarial review uses OCR 1.13.13 rules and GitNexus local analysis.
  All changed production files, tests, contracts and docs are reviewed. The shared
  detail loader opts into metric reads only for the public profile API, so note
  creation/editing retains its existing query cost (retained regression test).
  No OpenTelemetry instrumentation was found in the touched paths.

## Integration and remaining work

The existing getVoterDelegationHistory SQL is an older row-per-DRep source; the
active getVoter path reads timeline events, preserving repeated delegations and
automatic options. The PostgreSQL test proves three distinct events survive.
Rows have a boolean is_current, with a synthetic current row only on sync lag.
That row has no invented transaction, delegation date or epoch.

R6 numeric treasury totals remain blocked by #322. The previous live-stake and
previous delegator-count parts of R5 need a historical snapshot source and are
omitted. Do not mark this MR Ready or the issue In Review until these are settled.
The Votes-tab API/list work remains #319; redesigned pages remain #305/#308/#309.
No migration, deployment, data repair or indexer change is introduced here.

Remote CI: not checked; no pipeline/job was manually started, retried or watched.
Manual jobs (human only): app-preview after merge/approval; production on main
only after release promotion. Neither was run. The indexer deploy jobs are
conditional infrastructure jobs, not required by this change.

No explicit native closing relationship is created: project automatic issue
closing is enabled and GitLab documents that explicit issue links can close on
merge even without a closing phrase. Keep only non-closing Refs #303 text and
verify the reference through GitLab's related-MR readback where available.

Time: Not logged: fix. The run corrects existing participation/delegation API
behaviour, so the workflow's conservative billing rule applies to this mixed
corrective/API-extension ticket. No existing time entries are modified.
