# Proposal record (#372)

Started 2026-12-02T11:02:53Z. Base/target: release/2.0.0.

## Requirements and slices

- R1 Resolve a proposal/award by its existing ID; derive group/cycle and ordered step progress from its own cycle.
- R2 Vendor/administrator, requested/awarded/paid with availability; source text remains source text.
- R3 Both action identities, anchor, recipients/script flags, deposit, lifecycle dates and canonical tallies. Reuse ProposalsService and loadGovernanceTallies, never snapshot votes.
- R4 Distribution parts, contracts and matched-link provenance; stablecoins use actual contract milestone counts/amounts, never ADA progress.
- R5 Returns distinguish measured zero with scan scope, unavailable and shared/unattributable returns.
- R6 Lump-sum awards have recipient, amount, distribution transaction and group action, never their own action; name/request not published.
- R7 Cycle mandate available to list/detail; absent is null, configured-but-unindexed is explicitly unavailable.
- R8 Every source has read date; retain chain and reported figures separately.

Slices: shared input contract; existing action reader; proposal composition/import and mandate; verification/review.

## Sources and decisions

Read ticket and all system notes; linked #245, #369–371, #320, #374, #381, #383–384, #390, #414; root AGENTS/CLAUDE, README, CONTRIBUTING, backend README, CI, stack decisions, budget spec §§1–3, 6–8, 16–17; funding catalogue/schema/seed and retained research, #369/#370/#320/#412 implementation notes and canonical tally contracts. Referenced .claude constitution/templates and .spec are absent in this clean checkout; no adjacent project guidance exists. Ticket and merged spec are authoritative. GitNexus reports low reader impact (controllers/modules); newer funding classes are not indexed, so callsites are checked manually. Remote CI is not watched or triggered manually.

Shared contract is the validated optional `detail` snapshot on a proposal-list row. It carries financial/provenance input, not a second action/tally reader. Existing rows remain compatible. One canonical detail response is added as `record` while old upstream `data` remains unchanged for legacy IDs. Missing legacy membership is not guessed.

## Blockers

#371 financial API is not merged. No approved live vendor-contract reader or actual stablecoin milestone data is available; accept validated contract snapshots and calculate progress only from supplied milestones. Never invent counts from research ADA figures. Amaru/DAO/AlphaGrowth cycles are deferred by #369 due to missing required dates; do not fabricate dates or silently admit them. Snapshot Intersect returns are group-wide, not cycle-attributable: preserve that narrower evidence rather than relabelling them cycle totals. Legacy upstream IDs without a curated membership stay valid but cannot truthfully supply group/cycle.
The original research does supply a 2025 cycle return of 23,063,600 ADA, marked MATCHED, via two transactions matching cancelled Catalyst milestones. Import that cycle figure with its mark; for 2026 retain the verified group-wide 23,178,772 ADA and scope=group rather than relabelling it cycle-level. Never import per-proposal donated_back_ada=0 from the cancelled-milestone inference.

## HTTP contract

`GET /actions-proposals/:id` adds `record`. Curated chain IDs return `{data:null,record}` without requesting a discussion document with an action ID. Legacy upstream documents preserve `data` verbatim; a curated `detail.legacyIds` alias attaches that same record and source-format text. No guessed legacy/action matching. No curated membership returns `record:null` while the old document remains readable. Path IDs are encoded in upstream requests. A legacy document is requested while its record is composed, so the two reads do not add latency; record composition failures are not relabelled as upstream errors. Indexed action and mandate lookups share one `not imported` reader (`readIndexedAction`) and one `ACTION_REFERENCE` pattern. GET detail is anonymous and public-cacheable for 60 seconds.

`record` carries group identity/mechanism, cycle identity/state/dates/stale, all ordered cycle steps, vendor/administrator, three availability-tagged facts, separate reported/round figures, canonical action, mandate and (for awards) lump-sum action, recipient/distribution transaction, distribution/contracts/remaining unmatched amount, return evidence, source text availability and deduplicated sources. Action IDs resolve from hash#index to indexed CIP-129 IDs. Missing indexed action/mandate is `not imported`, not a missing proposal. Unavailable indexed epoch dates stay null, never use a mainnet epoch-duration formula. All recipients, amounts and deposits stay exact decimal lovelace strings. Metadata title/body is withheld on an anchor mismatch/error; anchor identity remains available. Each contract with a stored Sundae `instance` also carries `projectUrl`, its own page on Sundae's treasury site; a contract without one has no `projectUrl` and readers fall back to `source.url`. The only tally is the existing indexed action reader's `loadGovernanceTallies` result, preserving its unknown/partial states.

`GET /actions-proposals` and `GET /funding-groups/:group/cycles/:cycle` expose the same `mandateAction` envelope; no mandate is null. The list excludes bulky detail snapshot inputs from individual card rows.

## Import and rollout

Migration `1796210400000-ProposalDetails` adds detail to the 50 admitted Intersect proposal rows, preserving list order and IDs; replays are idempotent and rollback removes only those detail fields. The migration freezes its data and advisory-lock statement rather than importing an evolving runtime validator. Apply through the normal backend migration hook; no queue entity changes, new secrets, flags or external readers.

Import method: join the first two Intersect research cycles to the existing list IDs; preserve every vendor-contract identifier and MATCHED-link explanation. Keep grouped ADA payout components separate from individual contracts because research aggregates multi-contract payouts. The unmatched amount is enacted award minus matched ADA contract totals, marked derived, not a payment. Non-ADA research contracts do not import ADA dust as progress or invented asset/milestone counts. Return attribution uses the cycle's own marked evidence; never the misleading per-proposal inferred zero. Required dates are never guessed to admit deferred cycles. An editorial contract importer can supply validated actual milestone rows and the same composition calculates counts; no live importer is delivered here.

## Verification and review

Node 26.13.1 / pnpm 12.21.0. Disposable PostgreSQL 17 on loopback 55432 and Redis 7.0.15 on 56379; full application migrations/bootstrap and real provider/route wiring checked. Unit, SQL/HTTP, end-to-end, canonical cross-consumer tally, existing-ID/source-format, malicious lookup, exact-money, missing-action, scan-scope, duplicate-contract and stablecoin tests are retained. Red-first action/composition/schema failures were observed. Six test workers maximum (queue used two when concurrent with six frontend workers). No UI code changed and no new visual/browser acceptance claim is made.

Initial whole-package type checks exposed three existing #370 test typing errors; fixed by parsing fixtures/query schemas and typing the mock query argument, without changing assertions. CI browser-runner exposed seven missing shard-timing entries on release; use explicitly provisional existing-median estimates (12s), not fabricated measured timings. All 25 browser-runner tests pass. No tests were removed, skipped or relaxed. Baseline lint warnings remain, but no lint errors.

GitNexus's shared server cannot read this isolated clone for `detect_changes` and lacks the newer funding symbols. Impact calls were attempted; reader/controller/module callers and the full local diff are reviewed directly. OCR 1.13.13 selects files/rules only; no external reviewer runs. No new observability wiring exists in the touched paths.

Manual deployment jobs remain human-only: `app-preview`, then `production` at the appropriate release promotion; `weblate_screenshots` is unrelated and not required for this backend feature. They were untouched. Remote CI is not checked or watched; nothing is merged or deployed.

Final local results: backend 1,373 tests and 94 full-application e2e tests; frontend 2,864 tests; queue 279 tests, all passing. Format/lint/type/build checks pass in all three packages (lint retains pre-existing warnings). Quota PostgreSQL and actual BullMQ integration checks pass; scheduler migration 6/6 and browser-runner 25/25 pass. Unit tests unset AUTH_NETWORK_ID/AUTH_LOGIN_DOMAIN because the existing signer suite deliberately checks the unconfigured-network state; full-app checks use isolated test configuration. No external service acceptance or real stablecoin import was claimed.

Final inline adversarial review: all 27 changed paths (including data and docs) reviewed under OCR project rules; no remaining code findings. JSON provenance and scope were checked against retained research, not treated as fresh chain evidence. GitNexus change detection remains unavailable for the isolated checkout, as recorded above.

## Traceability

| Requirement | Passing retained tests | Commits |
| --- | --- | --- |
| R1 scope, ordered steps, existing IDs | proposal-record.service.spec.ts; proposal-record.sql.spec.ts; proposal-record.e2e-spec.ts | f87fd50d |
| R2 source text, facts, administrator | actions-proposals.service.spec.ts; proposal-record.service.spec.ts | f87fd50d |
| R3 indexed identities, recipients, epochs, canonical tally | proposals/proposal-record.spec.ts; proposals/proposal-record.sql.spec.ts; governance-tally-consumers.spec.ts | ca6294df; f87fd50d |
| R4 contract components/progress; R5 scoped returns | proposal-detail.contract.spec.ts; proposal-record.service.spec.ts; proposal-record.sql.spec.ts | 2d0ed700; f87fd50d |
| R6 award semantics | proposal-record.service.spec.ts | f87fd50d |
| R7 mandate/absence | cycle-mandate.service.spec.ts; proposal-record.e2e-spec.ts | f87fd50d |
| R8 source dates, separate figures, replay/rollback | proposal-record.sql.spec.ts; proposal-record.e2e-spec.ts | f87fd50d |

Tests prove the implemented adapters/contracts, not unimported production data. R4 actual live stablecoin milestones, R6 admitted real DAO awards and R1/R2 complete legacy-to-cycle membership remain blocked by the source gaps listed above. The MR remains Draft and the issue stays In Progress until those acceptance inputs exist. No native branch link is inferred from its name.
