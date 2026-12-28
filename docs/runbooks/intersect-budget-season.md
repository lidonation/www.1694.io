# Open an Intersect budget season

The operations lead records named owners for the governance lead, release operator,
and independent verifier in [#723](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/723)
or the season's change record before opening the season.

| Owner | Action |
| --- | --- |
| Governance lead | Watch the [module vote list](https://hydra-voting.intersectmbo.org/api/v0/votes). Record the new vote's `slug` and `_id`. |
| Governance lead | Add the cycle to [`catalogue-v3.json`](../../backend/src/funding-groups/data/catalogue-v3.json), the editorial catalogue (`catalogue-v2.json` is a frozen migration input), with dates, `state: open`, `pollThreshold` and `upstream.moduleVoteSlug` (the `slug`, not `_id`). Do not copy a previous ballot, proposal list or result. Open an MR for review. |
| Release operator | Run the catalogue check and seed on Preview. Verify the migration is applied and opt in all Preview queue workers with the intended endpoints. |
| Independent verifier | Confirm the next hourly run populates proposals, advances `last_success_at` and clears `last_error`. Compare proposal counts with the source. |
| Release operator | After Preview sign-off, run the check and seed on production using the same reviewed revision and live endpoints. The verifier checks the next hourly run there too. |
| Independent verifier | When voting opens, check that `ballot_id` matches the module's Ekklesia `votingUrl`. If discovery fails, the governance lead records the verified ID as `upstream.ballotId` in a reviewed catalogue change, then the operator rechecks and reseeds. Do not silently replace a conflicting ID. |
| Independent verifier | After certification and a final voter pass, check that `frozen_at` and the certification fingerprint exist, and the cycle reads `closed`. Compare certified results and votes; a second run must not change them. Later re-certification is an incident to track, not permission to change frozen data. |
| Release operator | [Export the frozen cycle](#write-the-freeze-back-to-the-seed-data). The governance lead reviews the seed file, migration and catalogue update. The verifier checks a clean rebuild. |

A cycle that closed before its source was declared (Intersect 2025 and 2026) is
read and frozen once by hand instead; see the [Ekklesia backfill](../implementation/722-ekklesia-backfill.md).

## Settings and checks

The chart sets `EKKLESIA_API_URL` and `INTERSECT_PROPOSAL_MODULE_URL`.
`queue.budgetUpstreamSyncEnabled` controls `BUDGET_UPSTREAM_SYNC_ENABLED`; only
literal `true` enables sync. Both networks default off until explicitly enabled.
To pause, set it to `false` and verify the rollout is complete; jobs running on
old pods may finish. Disabling sync also disables alerts. Enabled queue pods
check at startup, every five minutes and after sync attempts, even if the hourly
schedule stalls. Monitor queue pod availability separately: no pods means no alerts.

Install the approved **internal** Slack incoming webhook as
`BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL` through the protected `queue_env`
input that populates the environment's `www-1694-queue-secrets` Secret. Never
commit the URL or rely on a manual edit that a later deploy could overwrite. Restart the queue pods after updating it. Without
it, alerts still log locally. An error is claimed once per cycle per UTC day.
Slack delivery is attempted once (the treasury balance alerts on the same webhook are retried); investigate delivery warnings in the queue
logs. A source with no successful run has no stale timestamp; check its
`last_error` and escalate a missed first import.

From `backend/` on the reviewed checkout:

```sh
pnpm exec ts-node scripts/seed-funding-groups.ts --check
# Load the intended environment's DATABASE_* and Cardano gateway settings first.
pnpm exec ts-node scripts/seed-funding-groups.ts
```

Run `make db-stats` for local Compose. On Preview or production use authorized
read-only database access:

```sql
SELECT group_slug, cycle_slug, last_success_at, last_error, ballot_id, frozen_at,
       certification
FROM budget_upstream_source
WHERE group_slug = 'intersect'
ORDER BY cycle_slug;
```

## Write the freeze back to the seed data

1. After the verifier confirms the freeze, run the exporter from a writable backend checkout with read-only `DATABASE_*` access to the verified database:

   ```sh
   pnpm exec ts-node scripts/export-frozen-cycle.ts <group>/<cycle>
   ```

   Save the printed fingerprint and catalogue patch. The exporter writes to `src/funding-groups/data/`; it will not overwrite a different file for the same date. The date comes from certification, or for the approved 2025 legacy ballot from the last final-result update (ballot end if unavailable). That fallback is a file date, not a certification date.

2. Open one MR with the generated file, a new migration that imports the immutable artifact and calls `loadFrozenCycle`, and the catalogue update. Keep the existing action rows when updating `proposalList.submittedNotImported`; make sure the cycle registration and any action mapping migrate before its artifact. Run `pnpm exec ts-node scripts/seed-funding-groups.ts --check`.
3. Run the migrations in an empty disposable Preview database. Export the cycle again and compare bytes and fingerprints; check the proposal list and a sample of results and votes. The replay does not query Ekklesia or recapture gateway powers.
4. **Before deploying to any existing environment**, compare that environment's stored fingerprint if it has already frozen the cycle, and check for unfrozen upstream rows. An identical freeze is unchanged. The migration refuses a different freeze or an unfrozen import already holding rows. Stop on either conflict; record the fingerprints or row counts and have the governance lead reconcile them before deploying. Do not remove live rows or disable immutability to force a replay.

### Checked-in historical freezes (#724)

| Cycle | Basis | Proposals/results | Voter votes | Fingerprint |
| --- | --- | --- | --- | --- |
| 2025 | `legacy-final` (not certified) | 194 | 25,035 | `7844c66d2be310a74ac26c19dc8fd346765f0c51e63179c151c42826100daa37` |
| 2026 | `certified` | 69 | 6,244 | `cd124e2eb7630f4972a6938fc67f85925e8517ec73ac31169bc581bf754e64f8` |

Migration `1797001015000-FrozenIntersectCycles` imports the dated artifacts on
normal rebuild. Both use `historical` powers: no gateway snapshot is invented.
The public projection has zero skipped proposals and preserves 39/11 confirmed
action matches. Raw public Ekklesia payloads remain verbatim evidence, not
editorial copy; do not rewrite their prose to satisfy visitor-copy rules.
Migration rollback preserves immutable evidence; re-applying is a no-op. Removing
it requires a separately reviewed database restore. Local disposable PostgreSQL
replay is **not** shared Preview sign-off; do that separately under #723.

## Preview dry run

The independent verifier uses a disposable Preview installation with an isolated
DB and queue. Use a distinct fixture-cycle slug, never the existing 2026 slug.
Serve the [trimmed fixtures](../../backend/test/fixtures/ekklesia/) over HTTP with
module votes and proposals, ballot details and proposals, and per-voter records.
See the [local replay spec](../../queue-backend/src/budget-upstream-sync/certified-freeze.sql.spec.ts)
for response shapes. Set `queue.intersectProposalModuleUrl` and
`queue.ekklesiaApiUrl` to the replay API roots, then opt in. Never point shared
workers or production at fixtures.

1. Seed an open fixture cycle with only `upstream.moduleVoteSlug`. Replay module
   proposals without a ballot URL and check the first hourly import.
2. Add the module `votingUrl` and the ballot fixture without certification. Verify
   automatic ballot discovery and voter import; the cycle remains open.
3. Replay a closed, fully certified ballot. Verify the post-vote final pass and
   freeze; a second run must not change the stored fingerprint or votes.
4. Exercise a separate unfrozen fixture with success over three hours ago and
   replay a higher version for the frozen fixture. Verify both alerts reach the
   approved test channel once per cycle that UTC day and the frozen cycle never
   raises a stale alert.
5. Follow the [seed export and load steps](#write-the-freeze-back-to-the-seed-data) using a second empty disposable DB. Compare fingerprints and tear down the disposable installation.

Record owners, revision, network, UTC checkpoints, proposal and voter counts,
ballot ID, fingerprints before and after reload, alert evidence and any blocked
steps on #723. The local SQL replay is not a substitute for Preview sign-off.
