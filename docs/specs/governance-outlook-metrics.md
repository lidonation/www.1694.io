# Governance Outlook metrics (#261)

## Contract and scope

Extend `GET /misc/metrics` for the Home panel. Target `release/2.0.0`.
The six existing fields retain their names, units and counting scope. In particular,
legacy `totalVotingPower` is not repurposed as the alias-deduplicated split total,
and `totalRegisteredStakeAddresses` counts distinct delegating addresses, not
all registered stake credentials. No frontend or #290 analytics implementation.

- R1: Add `votingPower` with `delegatedToDReps`, `alwaysAbstain`,
  `alwaysNoConfidence`, `total`, all full ada numbers. Count active DReps once
  across ID aliases using `drepAliasKey`; the automatic options use
  `isVotingOption` and remain separate regardless of their hex. Preserve the
  legacy scope of active DReps; automatic options are included independently of
  their active flag.
- R2: Add `liveProposals`. Live means no ratification, enactment, dropping or
  expiry recorded, and expiration is absent or at least the chain epoch (the
  action remains eligible through its expiration epoch). Return null when the
  chain epoch is unavailable rather than treating expired pending rows as live.
- R3: Add `treasury.withdrawn` (sum of treasury proposal withdrawals enacted through `chainEpoch`)
  and `treasury.balance`, in ada, plus `treasury.epoch` for the balance, fetched for `chainEpoch` rather than a different epoch.
  The local database has no db-sync connection. Choose Koios `totals` with an
  explicit `KOIOS_TREASURY_URL` API base on the same network; never silently use
  mainnet for Preview. The indexer owner's confirmation remains a rollout check.
  Missing configuration, invalid payloads and upstream errors produce null
  treasury values, not a panel-wide 500. Malformed enacted withdrawal contents
  make withdrawn unknown, never a misleading zero. No MIR withdrawals counted.
- R4: Add `epoch`, `updatedAt` and `chainEpoch`. Epoch/time describe the oldest
  represented voting-power snapshot, not the request. Use `drep_epoch_stake`
  joined to the DRep's snapshot epoch, never generic row `updated_at` (metadata
  sync also changes it). Missing provenance returns null. Export one reusable
  stake-freshness helper for the directory work in #289. This is conservative
  snapshot provenance, not a claim that every indexer job completed successfully;
  recording a successful-sync marker remains #289's explicit work.
- R5: Preserve existing counts, live stake and voting power (total/live actions use
  one SQL statement so concurrent inserts cannot produce live > total); isolate treasury
  failures. Cache panel responses for 60 seconds, coalesce concurrent requests,
  and retry failed local loads rather than caching rejected promises. Koios
  requests use HTTPS only, a 5-second timeout and no redirects or Blockfrost credentials.
- R6: Test the split, aliases, lifecycle boundaries, stored freshness, null and
  malformed sources and cache behavior. Verify SQL with local PostgreSQL and
  compare a local endpoint response against same-network Koios at one epoch.
  Record separately anything that cannot be verified on the deployed indexer.

## Tests and rollout

Backend Vitest, TypeScript, ESLint, formatting and production build; SQL-backed
integration tests opt in with `METRICS_TEST_DATABASE_URL` against a disposable DB.
No migration. Do not change sync schedules or remote state to obtain a sample.

Configure `KOIOS_TREASURY_URL` (e.g. `https://preview.koios.rest/api/v1` for Preview,
`https://api.koios.rest/api/v1` for mainnet) only after checking network alignment.
Omit it to explicitly leave treasury unavailable. Compare the deployed response
with Koios and inspect its snapshot epoch before enabling the frontend. Home and
the directory apply their shared >24h / >=2 epoch stale rule in their own tickets;
null provenance must be treated as unknown/stale, not as current data.
