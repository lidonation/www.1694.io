# Refresh and clean-up jobs in the queue (#814)

Six jobs that ran on timers in every backend pod now run in the queue backend, so a run that did not do its work shows as a failed job on the [queue dashboard](../queue-dashboard.md).

| Job | Queue | When | Result |
| --- | --- | --- | --- |
| Fetch constitution texts | `constitution-texts` | every minute | `due`, `matched`, `mismatched` |
| Delete unused uploads | `upload-cleanup` | every minute | `expired`, `deleted` |
| Tie images to published comments | `budget-upload-recovery` | every minute | `reconciled` |
| Refresh DRep handles | `drep-handles` | checked every minute, refreshed daily | `refreshed`, `handles` |
| Remove old rate records | `interaction-rate-cleanup` | every hour | `removed` |
| Read treasury figures | `treasury-cache` | every hour | `epochs`, `read` |

The jobs live in `queue-backend/src/upkeep`. What both apps must agree on (keys, formats, storage, the Handle client) is in `packages/upkeep`.

## Requirements

- **R1.** The queue fetches constitution texts, on a fresh database too, without a backend restart.
- **R2.** The queue removes unused uploads and deletes their files. A live upload's file is never deleted, including one attached while the job runs.
- **R3.** The queue reconciles interrupted budget comment images.
- **R4.** The queue removes old interaction rate events every hour.
- **R5.** The queue refreshes the DRep handle list. The lookup stays in the backend and answers when the queue is down.
- **R6.** The queue fills the treasury cache. A backend restart reads nothing in the background, and the pages still work with an empty cache.
- **R7.** A run that could not do its work finishes the rest of its batch, then fails with counts. Nothing due, or another run holding the handle lease, succeeds.
- **R8.** The backend keeps only the settings refresh and the handle metrics log ([checked in CI](../architecture/services.md)).

## Rules

- The minute jobs run once per schedule (`attempts: 1`). A failed text waits for its backoff and a failed handle refresh holds its lease for 10 minutes, so an immediate retry would find nothing to do and turn the failure into a success.
- A text that arrives but does not match its hash was fetched: it counts as `mismatched`, is kept and retried, and does not fail the run.
- One constitution action that cannot be read, or a gateway that cannot list them, fails the run after the known texts are fetched.
- Each budget comment is tied in its own savepoint, so one that fails does not undo the others.
- A storage failure is reported by its error name only. Its message can hold the bucket and key.
- `ADA_HANDLE_ENABLED=false` completes the handle job with `{ "skipped": "switched-off" }`. A change to an `ADA_HANDLE_*` value rolls the queue pods as well as the backend pods.
