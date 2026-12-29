# App transactions and rank from cardano.org (#889)

A daily queue job reads the figures behind the [cardano.org leaderboard](https://cardano.org/apps/leaderboard/). The Body of work tab will show them for the apps in [`entity_work_items`](../implementation/886-entity-work-records.md). Nothing is shown yet.

## Requirements

- **R1** A daily queue job reads both files through the shared HTTP client. It is on the queue dashboard and in the list of recurring jobs.
- **R2** For each app it saves the transactions and rank over 30 and 365 days, and the date cardano.org gives the figures.
- **R3** The rank is the one the leaderboard page shows.
- **R4** Each dated snapshot is kept, once. The 30-day snapshots since 20 January 2026 are loaded with the tables.
- **R5** A missing, broken or changed file fails the run and keeps the last good figures.
- **R6** An entity's apps are found only by the labels in its records. An app that is in neither file is "not tracked", never zero.
- **R7** An entity with several apps gets each of them, never a sum.
- **R8** The source name and date stay with the figures, so a page can credit cardano.org.

## The files

They are in [`src/data`](https://github.com/cardano-foundation/cardano-org/tree/staging/src/data) of `cardano-foundation/cardano-org`, on the `staging` branch, under the Apache 2.0 licence. They change about every five days. No token is needed.

| File | Period |
| --- | --- |
| `tx-stats.json` | 30 days |
| `tx-stats-73epochs.json` | 365 days |

Each file is saved on its own, so a broken one does not hold back the other. A file is refused when a field is missing or renamed, an app is listed twice, it covers another period, or its date is in the future.

## Tables

- **`app_leaderboard_snapshots`**: one row for each period (`days`) and date (`generated_on`), with the `source` to credit and when we last read it (`read_at`).
- **`app_leaderboard_figures`**: the `transactions` and `rank` of each app in a snapshot. `label` is what `entity_work_items.ref` holds for a `leaderboard_app`.

Every app in the files is saved, not only those in our records. An app that is added to an entity later then has its history at once.

A file that is corrected under the same date replaces that snapshot.

## The rank

The page puts apps and verified on-chain standards, such as NFT minting, in one list. An app's rank there can be lower than the `rank` in the file, which counts apps only. Over the 30 days to 20 December 2026 the two differ from place 12 on.

`rankApps()` follows `unifiedData` in their [`leaderboard.js`](https://github.com/cardano-foundation/cardano-org/blob/staging/src/pages/apps/leaderboard.js): transaction messages (label 674) are left out, as they are until a visitor asks for them, and the Catalyst and Milkomeda labels count as one row each. If cardano.org changes those rules, change them here too. The page lists only the first 50 rows, so a lower rank cannot be checked there.

## The history

[`app-leaderboard-history-2026-12-20.json`](../../backend/src/entity-registry/data/app-leaderboard-history-2026-12-20.json) holds 62 snapshots from 20 January to 20 December 2026, taken from every commit of `tx-stats.json` and ranked by the same code. The file of 9 April is left out: it listed four apps twice, and cardano.org corrected it the next day.

cardano.org changed how it writes 11 labels: ten had a space until 20 January (`liqwid finance`, now `liqwid-finance`), and Genius Yield was `geniusyield` in ten files from April to June. The history has them under the label of today, listed in the file under `relabelled`, so an app's trend starts where its figures do. `intersect-budget-contracts` became `intersect` in October, but until then both were listed side by side, so they stay apart.

When cardano.org changes a label again, the app becomes "not tracked" and its new figures start under the new label. A migration must then change `ref` in `entity_work_items` and `label` in `app_leaderboard_figures`. The job never guesses that two labels are the same app.

A few dates are missing because cardano.org did not publish them. If the job does not run for more than five days, a snapshot can be missed too. It is still in their Git history.

## Reading an entity's apps

[`readEntityApps()`](../../backend/src/entity-registry/entity-apps.ts) returns each app with its figures, its 30-day trend and one of these:

| `status` | Meaning |
| --- | --- |
| `tracked` | At least one of the latest files lists the app. A period that does not list it is null: cardano.org counted no transactions for it then |
| `not_tracked` | Neither file lists it. That says nothing about how much it is used |
| `not_read` | A file has not been read yet, so we cannot tell |

Only the apps in `appStats` count. The page also shows a few apps that are counted by a transaction label instead, such as Reeve and TapDano, in its list of standards. We do not save those, so such an app would be "not tracked" here while the page lists it.

In the trend, null means that the snapshot did not list the app. The leaderboard may not have tracked it yet, so do not draw it as zero.

## Test cases

| Requirement | Test |
| --- | --- |
| R1 | `queues.module.spec.ts`, `ci/tests/backend-timers.test.py`, `leaderboard.spec.ts` |
| R2–R5, R8 | `queue-backend/src/leaderboard/leaderboard.spec.ts`, with saved copies of the files of 20 December 2026 |
| R6–R8 | `backend/src/entity-registry/entity-apps.sql.spec.ts` |
