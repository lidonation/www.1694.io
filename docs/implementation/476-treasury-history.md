# Treasury history (#476)

## Local read contract

- `treasury_epochs` is one row per network and **closed** epoch `E`. The first
  block of `E+1` supplies the closing `ada_pots` snapshot; its treasury balance
  is compared with the opening snapshot from `E`. Transactions belong to their
  block epoch. Boundary effects (withdrawals and deposit returns on entering
  `E+1`) belong to the flow for the closing epoch `E`. Do not join boundary
  effects to proposal lifecycle epochs without this offset.
- `treasury_movements` stores one donation per valid transaction, with every
  distinct payment/stake address pair from its spending inputs. Inputs do not
  prove who donated or apportion the amount; stake addresses can be absent.
  Proposal and pool forfeitures are identified by action reference and pool
  ID respectively, with separate kinds. Signed pre-Conway `pot_transfer` rows
  are not donations. Paid and unpaid enacted withdrawals are separate; legacy
  instantaneous reward payments from the treasury are a separate debit.
- Amounts are exact bigint lovelace, handled as decimal strings by Node. The
  reward income is the treasury delta plus paid withdrawals (including legacy
  treasury rewards), less donations, forfeitures and net inter-pot transfers.
  The reward/reserve pots, stake withdrawals, recorded refunds and opening fee
  pot independently reconcile that residual. Unregistered staking rewards are
  part of reward income. The ledger's prior protocol rates, opening reserves,
  network slot coefficients and previous epoch's production bound the income
  and derive the fee-to-reserves split. Any division remainder is assigned to
  the reserves part; the stored income total is never rounded.
- A row with incomplete evidence or a failed reconciliation keeps the pots and
  known movements and has `complete = false`, a reason, and **null** income
  fields. `income_derived` flags the fee/reserves split when available. Treat
  those movements as partial. An absent source or a failed read publishes no
  synthetic epoch, amount or freshness timestamp.
- `treasury_history_sync` stores the latest epoch actually persisted and the
  last successful read timestamp. Catch-up advances it in the same local
  transaction as each epoch and its movements. A healthy caught-up poll renews
  the timestamp without rewriting any epoch. There is no public endpoint in
  this change.

Sources: [Analytics §5.1](../specs/ui-ux/11-analytics.md#51-how-ada-enters-the-treasury-and-what-counts-as-a-donation),
[db-sync schema](https://github.com/IntersectMBO/cardano-db-sync/blob/c49b7268a2f33ed0eb2e3341ad8fa15005fddfad/doc/schema.md),
[db-sync boundary events](https://github.com/IntersectMBO/cardano-db-sync/blob/c49b7268a2f33ed0eb2e3341ad8fa15005fddfad/cardano-db-sync/src/Cardano/DbSync/Era/Universal/Insert/LedgerEvent.hs),
[pool retirement](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/shelley/impl/src/Cardano/Ledger/Shelley/Rules/PoolReap.hs),
[Conway epoch](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/conway/impl/src/Cardano/Ledger/Conway/Rules/Epoch.hs),
and [reward pot](https://github.com/IntersectMBO/cardano-ledger/blob/eac9a8b9b21c07f33a5191bd4294648b2303fc40/eras/shelley/impl/src/Cardano/Ledger/Shelley/LedgerState/PulsingReward.hs).

## Rollout and verification

The migration is additive. The indexer schedules `treasury-history-recurring`
through the existing BullMQ scheduler. The API consumes that queue so it can
reuse the very same network-guarded, read-only db-sync pool as voter history.
A poll starts with the first held epoch and publishes at most eight new epochs;
only closing snapshots at least `k` blocks deep (2160 mainnet, 432 Preview)
are eligible. This deliberately delays the latest close to avoid persisting a
short rollback. Polls run every 15 minutes and never reinsert an epoch. If
the next epoch's closing `ada_pots` row is missing, the poll stops with
`source_gap` and logs a warning instead of skipping that epoch.

Keep `TREASURY_HISTORY_SYNC_ENABLED` unset or `false` until the db-sync owner:

1. Confirms whether the voter-history setting should be shared. Set the
   API's `VOTER_HISTORY_DBSYNC_URL` to a read-only role when sharing is approved,
   with `VOTER_HISTORY_NETWORK` matching `CARDANO_NETWORK` and
   `VOTER_HISTORY_DBSYNC_COMPLETE=true` only for a verified full-history source.
   The source should have the full unpruned spending inputs and outputs,
   ledger pots/params, governance events, stake and pool certificates and refunds.
2. Verifies mainnet and Preview coverage and resource budgets for the source
   queries. Confirm the balance and fee pot against the `ada_pots` row for
   `E+1`, and compare every valid `tx.treasury_donation > 0` and its spending
   inputs in block epoch `E` with the stored movements. Compare the latest
   observed balance only to a reference for the **same** closing boundary.
   Complete this live check before serving the history publicly.
3. Enables `TREASURY_HISTORY_SYNC_ENABLED=true` on the API and checks the
   BullMQ result, latest local epoch/read time and any incomplete reasons.
   Disable the flag to pause ingestion without discarding existing history.

Run the local PostgreSQL fixtures with `QUOTA_TEST_DB_URL` set to a disposable
PostgreSQL database: `pnpm --dir backend test --maxWorkers=2 src/treasury`.
