# Governance action vote rows (#415)

Started 2026-12-02T01:03:27Z. Target `release/2.0.0`.

## Requirements

- R1: validated body/vote/query/sort/page/pageSize API, ten by default, five supported.
- R2: latest vote rows, deterministic power/time sort, unfiltered per-body counts.
- R3: voter identity/name/script, power provenance, time/epoch, anchor and replaced vote.
- R4: every seated committee member; null vote and no power where appropriate.
- R5: every action scanned for votes, all bodies enriched from verified transaction CBOR.
- R6: retain earlier votes on replay, never regress chain order.
- R7: exact historical power sources; pool metadata and term-scoped committee names.
- R8: migrations and seeded SQL/chain/HTTP tests.

## Contract

`GET /proposals/:id/votes` extends the existing proposal record resource. Accept the stored action ID (`hash#index`), bare transaction hash (index zero), and CIP-129 gov_action ID. Query: `body=dreps|pools|committee`, `vote=yes|no|abstain`, `q`, `sort=power|newest|oldest`, `page`, `pageSize` (1–100).

Response: `items`, `meta` (totalItems, currentPage, itemsPerPage, totalPages), `counts` keyed by public body, and `committeeState=available|unavailable`. Counts are not changed by row filters. Missing identities, history, epoch or power stay null, never invented zeroes. Committee rows have no stake figure.

Vote power is the vote-epoch historical stake, not today's delegated stake. Preserve the provider's per-vote power when supplied; fall back only to exact epoch stored stake. Expose `powerEpoch` and `powerSource`. This describes the row, not the evaluating-epoch ledger tally; #320 retains authority over tally semantics.

## Guidance consulted

Ticket #415 and all comments; linked #412, #320, #422; related #414, #319, #361, #423 and comments; root AGENTS, CLAUDE, CONTRIBUTING; governance-actions spec sections 3, 5.4a, 5.10, 10–11; established tally, snapshot and chain reader code; CI. `.claude/docs` and `.spec` are absent in this checkout. Contribution release-specific branch rule overrides its older general dev default. No frontend or live infrastructure changes.

## Decisions and source limits

The existing committee epoch source remains authoritative; do not infer historical membership from today's committee. Missing/invalid snapshot is explicitly unavailable. Curated names are stored by network/credential/term, nullable until supplied. No unapproved names are seeded. Existing quota admission and resumable item transactions govern provider calls. No live backfill or deployment is run by implementation.

## Implementation and verification

- API accepts the three action-ID forms, resolves by transaction and index to the provider-stored primary key, and returns `canonicalId` for redirects. It does not assume the provider stores `hash#index` as its primary key.
- `proposal_vote_history` keeps verified chain-positioned observations. The current row still uses its existing unique identity. Replaying older votes cannot replace the last vote; same-position replay can fill missing fields without changing known stake. Committee history searches every approved hot-key alias for the term.
- Every open action and every not-yet-complete terminal action is a vote target, without the former 500-action cap. Terminal scans are frozen only after a full successful scan, all row facts are present, and two epochs have elapsed since closure. This conservative settling window allows provider catch-up. Unverified action metadata is still retried after that marker. Existing quota admission and durable staging are unchanged.
- Matched action anchors are not fetched again. Pool metadata, including negative results, is cached for one day; a deferral does not erase the old name.
- Stake remains an exact lovelace decimal string. Missing stake is filled only from the vote epoch's `drep_epoch_stake`, or complete pool `governance_stake_epoch_members` snapshots, never current delegation. Unknown/ambiguous values remain null and keep terminal ingestion eligible for retry. `powerSource=stored_vote` is deliberately not a claim that a live provider comparison was done.
- Committee membership uses the exact deciding epoch and the established network/epoch-semantics gate; while the Mainnet settings are missing it uses the members kept in code (#882). Missing or partial membership returns `committeeState=unavailable`, with null committee counts, rather than inventing a zero-member committee. A seated member with no hot key remains listed as a non-voter. Names use network, cold credential and inclusive term boundaries; conflicting curated terms yield null, not an arbitrary identity.
- Apply canonical backend migrations once to the shared database, before the new queue image starts. Queue copies exist for independent deployments, not a second application to the shared DB. The power-sort index is concurrent with `transaction=false`; the already-configured `migrationsTransactionMode=each` is required. Rollback removes the new history/name tables, not current vote rows, so export new history before an intentional rollback if it must be retained.

### Local checks

Backend: 1,253 tests passed with every optional integration database configured. Queue: 279 tests passed, including a real ORM target-selection test, verified CBOR for all bodies, arbitrary replay ordering, source availability, and PostgreSQL migration/row tests. Unchanged frontend: 2,727 tests passed. Affected source formatting, all three package typechecks and lints, both Nest builds, backend production build and the unchanged Next production build passed. Existing warning-level lint findings remain; no rules were weakened. Remote CI was not checked, triggered, retried or watched.

### Review

OCR 1.13.13 selected 28 changed files. All 27 source/test/doc files were reviewed; only the generated pnpm lockfile was excluded from line-by-line review (its pinned bech32 2.0.0 dependency resolution was checked). Both migration copies match byte-for-byte. Fixed during review: provider primary-key lookup, committee history across hot-key rotation, actual ORM physical-column translation, lock-safe index DDL and nested conditional style. No remaining code findings. GitNexus's remote index cannot see this isolated checkout and lacks the newer reader; its empty change result is not used as evidence. Actual callers and the full local diff were reviewed directly.

## Remaining go-live checks

The MR stays Draft because live completeness cannot be certified without the sources named in the ticket. No live credentials were borrowed and no deployment/backfill was run.

1. Governance-literate sign-off of the vote-epoch row figure versus the separate evaluating-epoch ledger tally. Match actual Preview rows against #320's historical source and verify pool snapshot coverage; do not promote if real votes remain without power/time/epoch.
2. Supply Darlington's approved, attributed committee names by term in `committee_member_names`; no unapproved names are seeded. Existing membership producers must supply complete historical terms and exact hot-key aliases. Preserve the existing mainnet semantics sign-off gate.
3. Human rollout: existing `app-preview`, then an explicit `pnpm --dir queue-backend job:trigger governance-sync --only=metadata-votes` under existing quota controls, followed by one API/DB completeness smoke check. `production` remains a separate manual promotion. Optional manual `weblate_screenshots` is not required for this backend-only change. No remote manual job was touched.
4. Check the returned counts, names, replaced votes, historical power and anchors against real actions for all three bodies before removing Draft. Earlier votes already overwritten before this feature can be restored only if the provider's historical pages still contain them; unknown history is null, never inferred.

## Requirement traceability

| Requirement | Retained evidence | Commit |
| --- | --- | --- |
| R1 | `backend/src/proposals/proposal-votes.spec.ts`, `proposals.validation.spec.ts` | 25d40c84 |
| R2 | `backend/src/proposals/proposal-votes.sql.spec.ts` | 25d40c84 |
| R3 | `proposal-votes.sql.spec.ts`, `proposal-votes.service.spec.ts`, queue chain tests | 25d40c84, 5c09e166 |
| R4 | backend SQL and availability tests | 25d40c84 |
| R5 | `queue-backend/src/workers/action-vote-targets.sql.spec.ts`, `action-votes.spec.ts`, `vote-sync.spec.ts` | 5c09e166 |
| R6 | `queue-backend/src/workers/vote-chain.sql.spec.ts` | 5c09e166 |
| R7 | `queue-backend/src/workers/vote-enrichment.spec.ts`, provider tests; live source checks above outstanding | 5c09e166 |
| R8 | backend SQL migration up/down and concurrent index test; all-body SQL tests | 25d40c84, 5c09e166 |
