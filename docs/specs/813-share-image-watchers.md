# Share image watchers in the queue (#813)

Part of the "Recurring jobs in the queue" milestone, after #806 and #807.

## Requirements

- **R1** The watchers that notice an outdated share image run in the queue-backend, beside the worker that draws it. The backend runs none.
- **R2** What a watcher last saw is shared by every queue pod: one change adds one render, whichever pod runs next.
- **R3** A restart redraws nothing by itself, and changes made while the pods were down are picked up.
- **R4** A watcher that only repeats an existing sweep is dropped.
- **R5** A run that could not read its source or queue a render fails its job and keeps the last saved view. A run without changes succeeds with a count of zero.
- **R6** API routes still queue a render when a request changes something.

## Watchers compared with the sweeps

| Watcher | Existing sweep | Decision |
| --- | --- | --- |
| Governance actions, 5 min | Hourly, live actions | Moved: it is faster, sees the final state, and redraws tied budget proposals and paid entities |
| Surveys, 5 min | Daily, live surveys | Moved: it sees new responses and the final tally |
| DReps, 15 min | Once per epoch, active DReps | Moved: it sees new names and photos, and retirement |
| Funded entities, 15 min | Daily | Moved: it sees registry edits |
| Voters, hourly check | None | Became the `voter` sweep. It was an epoch sweep already, like the DRep one |

## Design

- The four watchers are jobs on their own `og-watch` queue, scheduled in `recurring-jobs.json`. Its limit of one run at a time keeps two pods from comparing at once, and a burst of renders never delays detection.
- They read the backend's public API at `OG_SOURCE_API_URL`, as the renderer does, and the entity registry from Postgres.
- State is in Redis: the hash `og-watch:seen` holds each watcher's last view, `og-watch:swept-epoch` the last epoch each once-per-epoch sweep covered. It is saved after the renders are queued.
- The first run after this ships, or after Redis is emptied, records a baseline and queues nothing. The sweeps cover changes made before it.
- When single records or tallies are unreadable, the run queues what it could read, keeps the last view of the rest and then fails, naming the first one.
- A failed page of the DRep directory is tried again after 6 seconds, up to four times: the backend refuses every page for 5 seconds after one fails. The walk gives up after 10 minutes, because the other watchers wait behind it. The DRep sweep and the backfill read the directory the same way.

## Test cases

| Requirement | Test |
| --- | --- |
| R1 | `queue-backend/src/og-images/watch/*.spec.ts`, `queues.module.spec.ts` |
| R2, R3 | `og-watch.spec.ts`, `queue-backend/test/og-watch.integration.ts` (real Redis), `og-render.spec.ts` for the epoch sweeps |
| R4 | `types/voter.spec.ts`, `types/drep.spec.ts` |
| R5 | `og-watch.spec.ts`, `governance-action.watch.spec.ts`, `survey.watch.spec.ts`, `drep.watch.spec.ts` |
| R6 | `backend/src/og-images/voter-og.watch.spec.ts`, `og-render.enqueuer.spec.ts` |

After deployment, compare the number of renders per day on Preview with the days before.
