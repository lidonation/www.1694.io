# Backfill Intersect 2025 and 2026 from Ekklesia (#722)

Both Intersect budget cycles were imported already `closed`, with only their on-chain withdrawals. This change gives them their full off-chain record (194 proposals for 2025 and 69 for 2026, with results and DRep votes), frozen by the same code a live season uses. Contract: [Ekklesia budget sync spec](../specs/ekklesia-budget-sync.md), R1 and R7.

## What changes

- `backend/src/funding-groups/data/catalogue-v3.json` is the editorial catalogue: the frozen v2 migration input plus `upstream` on the two Intersect cycles (2025: ballot `680d1b63565577986442d123` only; 2026: module vote `cardano-budget-2026` and ballot `6a1512d782978c99456fe6de`). `seed-funding-groups.ts` imports v3 by default. Importing it opens both sources without changing either cycle's state, proposal list or actions.
- `queue-backend/src/backfill-budget-upstream.ts` runs the hourly proposal read, a final voter pass and the freeze once for the named cycles. It refuses any cycle that is not already `closed`, so it never captures gateway powers: a freeze records powers only for a live close, and a late read is never the close-time snapshot ([373](373-budget-snapshots.md)).
- The 2025 ballot freezes under the approved legacy exception (`basis: legacy-final`); 2026 freezes as certified. See R7 in the spec.
- `budget-action-links-2026-12-18.json` holds the 39 (2025) and 11 (2026) withdrawal-to-proposal pairs. Each action's own CIP-108 anchor names its proposal: the Ekklesia proposal for 2025 ("Project Proposal In Ekklesia") and the Hydra module proposal for 2026. Titles are not used.
- The hard-coded 2025 summary (`historicalPollSummary`) is gone. The frozen record serves the same facts (table below). On a proposal page with no 1694 poll of its own, which is where the summary used to appear, a closed Ekklesia result now decides the proposal. Neither a 1694 tally nor the Preview-only GovTool archive (`GOVTOOL_BUDGET_ARCHIVE_ENABLED`) is read for it, so the archive's GovTool poll counts can no longer appear beside Ekklesia's result.

## Run it (Preview first, then production)

Run each step as an authorized operator, against one environment at a time. Preview must pass the checks before production is touched.

1. Deploy the release containing this change.
2. Import the catalogue from the backend image or a checkout with that environment's `DATABASE_*`:

   ```sh
   pnpm exec ts-node scripts/seed-funding-groups.ts --check
   pnpm exec ts-node scripts/seed-funding-groups.ts
   ```

   The import needs no gateway read, because neither cycle changes state. Afterwards `budget_upstream_source` has two unfrozen rows. **When `queue.budgetUpstreamSyncEnabled` is on, this import is the point of no return for the environment:** from then on the hourly `budget-upstream-sync` and `budget-upstream-voters` jobs read these cycles and may freeze them on their own. That is the same code path; run the backfill straight away so the report and checks come from one run. The backfill itself does not depend on that setting: running it is the explicit opt-in for these two closed cycles, and once frozen they need no hourly sync ([season runbook](../runbooks/intersect-budget-season.md)). If the backfill finds a cycle being synced, it stops and asks to be run again.

3. Run the backfill in the queue-backend pod, which already has the database, Redis and Ekklesia settings:

   ```sh
   node src/backfill-budget-upstream.js intersect/2025-cardano-budget intersect/cardano-budget-2026 > backfill.json
   ```

   The command shares Ekklesia's 30-requests-a-minute quota with the workers through Redis. The final voter pass reads every Ekklesia DRep record once per cycle, about 17 minutes in total, and resumes after a rate-limit wait without losing its progress. The command prints one JSON report per cycle and exits `0` when both are frozen, `2` when one is not, and `1` on an error. Each cycle's cause goes to stderr.

4. Check the report against the expected values below and Ekklesia's own pages, then record the counts and fingerprints in the MR or the release note.
5. Run it a second time. Every report must show `"sealedNow": false` with the same fingerprints, and nothing is read from Ekklesia.
6. Repeat steps 2 to 5 on production.

If a step fails, nothing is half-frozen: a freeze is one transaction. Fix the cause shown on stderr (`budget_upstream_source.last_error` holds it too) and rerun.

## Expected report

From the local run on 2026-12-18 against live Ekklesia and Hydra reads (fresh database, all migrations, catalogue v3 and the 2026-11-19 proposal lists):

| Cycle                           | Basis          | Proposals | Results | DReps | Votes  | Fingerprint        |
| ------------------------------- | -------------- | --------- | ------- | ----- | ------ | ------------------ |
| `intersect/2025-cardano-budget` | `legacy-final` | 194       | 194     | 183   | 25,035 | `7844c66d…0daa37`  |
| `intersect/cardano-budget-2026` | `certified`    | 69        | 69      | 112   | 6,244  | `cd124e2e…54e64f8` |

Full fingerprints:

- 2025: `7844c66d2be310a74ac26c19dc8fd346765f0c51e63179c151c42826100daa37`
- 2026: `cd124e2eb7630f4972a6938fc67f85925e8517ec73ac31169bc581bf754e64f8` (snapshot `6a3564aba86f3df8c124c92c`, version 1, certified 2026-06-19 15:47:55 UTC)

Another environment reads the same public data, so its counts and spot checks should match. Its fingerprints can differ, because a fingerprint covers the stored proposal projections and a provider can still change a closed proposal's record (a 2026 module comment count, for example). Record each environment's fingerprints rather than expecting these. A re-certification of 2026 is flagged by the hourly job and never rewrites the freeze.

Checks made on the local run:

- Per proposal and option, the stored DRep votes equal Ekklesia's reported DRep counts for 194 of 194 2025 proposals and 68 of 69 2026 proposals. The exception is Ekklesia's own: on 2026 "Cardano Enterprise Adoption: Production Ticketing Platform" (`6a1512d73ea9a75799cf8f0b`), its voter records list 19 Abstain votes while its certified result counts 18, with no excluded voters reported. Both are stored as Ekklesia reports them, and the certified result is the tally. For 2026, Ekklesia's DRep `totalVotes` counts Yes and No only (Abstain is a separate option), so compare per option, not against `totalVotes`.
- The full run took 15 minutes (09:19 to 09:34 UTC), almost all of it the rate-limited voter pass. The second run took 1.5 seconds, sent no Ekklesia request, returned the same report with `sealedNow: false`, and left `budget_upstream_source` byte-identical.
- Through `CycleProposalsService`, the lists hold 194 rows (39 joined to their on-chain withdrawals, 155 off-chain only) and 69 rows (11 joined, 58 off-chain only), the CSV exports carry the same rows, `submittedNotImported` is measured at 0 for both, and freshness reads final and not stale.
- No `budget_cycle_close` row was written: no DRep powers were recorded for either cycle.

## Facts that replaced the hard-coded 2025 summary

| Fact                  | Retired summary (research 2026-11-19)       | Frozen Ekklesia record                                                                  |
| --------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------- |
| Proposals in the poll | 194                                         | 194                                                                                     |
| Proposals that passed | 40 ("over 50% of participating DRep stake") | 40 with DRep Yes above 50% of Yes plus No power (the reader's threshold)                |
| Poll closed           | 2025-05-05 23:59 UTC                        | Ballot `votePeriodEnd` 2025-05-05 23:59 UTC                                             |
| Responding stake      | More than 3.8B ada                          | 4,279,576,588 ada across the 183 responding DReps (Ekklesia's ballot DRep voting power) |

## GovTool archive on Preview

`GOVTOOL_BUDGET_ARCHIVE_ENABLED` serves `preview.gov.tools/budget-proposals-2025/<id>.json` for 2025 proposals on Preview. Its polls are GovTool's own pre-ballot DRep polls, headcounts with no voting power or Abstain, read 2026-12-18 and still marked active: #13 "KuberIDE Platform Maintenance & Developer Experience Enhancement" 0 Yes / 8 No, #14 "DRep Incentivization Framework" 11 Yes / 20 No, #20 "Daedalus Maintenance and Enhancement Proposal" 4 Yes / 6 No. They are a different poll from the Ekklesia DRep ballot and cannot be reconciled with it. The archive stays available as that poll's history, but it is never read as the decision for a proposal that has a closed Ekklesia result: the Ekklesia record is the authority.

## Spot checks against Ekklesia

Each row compares the frozen DRep Yes, No and Abstain counts and voting powers with Ekklesia's proposal detail endpoint (`/api/v0/proposals/<id>`), the record the [2025](https://intersect.ekklesia.vote/ballots/680d1b63565577986442d123) and [2026](https://intersect.ekklesia.vote/ballots/6a1512d782978c99456fe6de) ballot pages show. Read 2026-12-18; all six match exactly.

| Cycle | Proposal                                                                                    | On-chain       | Yes | No  | Abstain | Match |
| ----- | ------------------------------------------------------------------------------------------- | -------------- | --- | --- | ------- | ----- |
| 2025  | Midgard - Optimistic Rollups (`680d1b64565577986442d276`)                                   | `8ad3d454…#0`  | 139 | 11  | 6       | yes   |
| 2025  | Blockchain Adoption Map for Brazilian Agribusiness (`680d1b63565577986442d126`)             | none           | 3   | 107 | 10      | yes   |
| 2025  | Catalyst 2025 Proposal by Input Output (`680d1b63565577986442d244`)                         | `8ad3d454…#23` | 127 | 18  | 7       | yes   |
| 2026  | Dano Finance: DeFi Kernel, American Options, and Orderbook SDK (`6a1512d73ea9a75799cf8edc`) | none           | 30  | 33  | 27      | yes   |
| 2026  | Bringing Real-World Payments to Cardano with Wirex (`6a1512d73ea9a75799cf8f0e`)             | `b3d452bf…#0`  | 52  | 27  | 19      | yes   |
| 2026  | Cardano Enterprise Adoption: Production Ticketing Platform (`6a1512d73ea9a75799cf8f0b`)     | none           | 39  | 38  | 18      | yes   |

Repeat these on Preview and production after each run.
