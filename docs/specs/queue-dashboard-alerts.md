# Every queue on the dashboard, with alerts (#807)

Part of the "Recurring jobs in the queue" milestone, after #806.

## Requirements

- **R1** Every queue the queue-backend runs is on the queue dashboard (`queues.1694.io`).
- **R2** The scheduler and the dashboard read one shared list, `queue-backend/src/queues/queue-list.ts`. A schedule for a queue that is not on it is refused.
- **R3** Queues and jobs show plain names that say what they do. The Redis keys and stored job names stay as they are, because renaming them would strand live jobs and schedules.
- **R4** `GET /metrics` reports, for every queue, jobs by state, jobs that failed every attempt and how long the oldest due job has waited. For every recurring job it reports the time of the last success.
- **R5** Prometheus alerts on each of those for every queue, and when the figures are missing.
- **R6** A run that did not do its work fails its job. A job switched off in settings completes with `{ "skipped": "<reason>" }`.
- **R7** Job data, progress and results hold counts and internal IDs only: no email addresses, chat IDs, message text, tokens or keys.

## Last success

The queue-backend stores the time of each recurring job's last completed run in the Redis hash `recurring-jobs:last-success`, field `<queue>/<schedule id>`. BullMQ's own completed list cannot answer this: it is trimmed per queue, so frequent jobs push out rare ones.

A job that has never succeeded counts from the first time it was watched. A schedule that is switched off or dropped is no longer watched and its field is deleted. A skipped run counts as a success, so a job switched off in settings never looks broken.

A job is overdue after two of its longest scheduled gaps plus 15 minutes: 17 minutes for a job that runs every minute, a little over two hours for an hourly one, a little over two days for a daily one. The gap is read from the schedule, so a new job needs no threshold of its own.

## Adding a queue

1. Add it to `queue-list.ts` with a title, a description and a plain name for each job.
2. If it runs on a schedule, add that to `queue-backend/src/scheduler/recurring-jobs.json`.
3. Pass `{ metrics: WORKER_METRICS }` in the worker's `@Processor`, or its failures are not counted.

`queue-backend/src/queues/queues.module.spec.ts` fails when a worker or a schedule uses a queue that is not on the list, when a scheduled job has no plain name, and when a worker does not pass `WORKER_METRICS`. It cannot know about a schedule that was never added.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R2, R3 | `queue-backend/src/queues/queues.module.spec.ts`, `queue-backend/src/scheduler/job-scheduler.service.spec.ts` |
| R4 | `queue-backend/src/queues/queue-metrics.spec.ts`, `recurring-runs.spec.ts`, `queue-backend/test/queue-metrics.integration.ts` |
| R5 | `ci/tests/chart-queue-monitoring.test.sh` |
| R6 | the worker specs of budget sync, budget voters and share images |
| R7 | `queue-backend/src/queues/queue-board.adapter.spec.ts` |
