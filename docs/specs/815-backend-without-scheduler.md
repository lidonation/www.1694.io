# No recurring work in the backend (#815)

The last part of the "Recurring jobs in the queue" milestone, after #806 to #814. How it works now is in
[Services and background work](../architecture/services.md); the jobs are in
[Recurring jobs](../recurring-jobs.md).

## Requirements

- **R1.** The backend loads no scheduler and does not depend on `@nestjs/schedule`.
- **R2.** CI fails when backend code, or a shared package it uses, has `@Cron`, `@Interval`, `@Timeout`,
  an `rxjs` timer, an unlisted `setInterval` or an unlisted start-up hook. Each listed use has a reason beside it.
- **R3.** DRep name recovery, the one recurring job no other ticket covered, runs in the queue. Search
  works without the queue and without Redis.
- **R4.** No setting or secret that only the moved jobs read is left in the backend.
- **R5.** Two backend pods are safe: pods that start together apply each migration once,
  and a pod that loses the migration lock stops.
- **R6.** Production runs two backend pods and two queue pods. Preview runs one of each.
- **R7.** One page lists every job with its schedule, its queue and what to do when it fails.

## What the search for other work found

| Work | Decision |
| --- | --- |
| `DrepNameIndex`, every 15 minutes from start | Moved (R3) |
| Settings refresh, handle metrics log | Stay: each concerns one process |
| HTTP client start-up hook | Stays: it sets up the client |
| `HandleBackfill`, `HandleWarmup` | Stay: a request starts them, and they stop after about a minute |
| Footer wallet, activity and similar caches read again in the background | Stay: a request starts them |

No secret could be removed (R4). The backend still sends claim confirmations and chat test messages,
links chat accounts, serves uploads and signs sponsored fees, so its routes read every secret the moved
jobs shared. `ENTITY_MAIL_LAYOUT_APPROVED` and `ENTITY_MAIL_TEXT_APPROVED` are no longer read there.

## Test cases

| Requirement | Test |
| --- | --- |
| R1 | `backend/src/app.module.graph.spec.ts`, `ci/check-backend-timers.py` |
| R2, R7 | `ci/tests/backend-timers.test.py` |
| R3 | `queue-backend/src/upkeep/drep-names.spec.ts`, `backend/src/governance/drep-name-index.spec.ts` |
| R5 | `backend/src/common/run-migrations.sql.spec.ts` |
| R6 | `ci/tests/chart-availability.test.py` |

## Checks on Preview after the deploy

1. The backend pod is ready. Vote with sponsored fees, link a chat account and upload a file.
2. Scale the backend to 0 for ten minutes. Every job due in that time still succeeds on the queue
   dashboard, except those that read the API: `sitemap`, `og-watch` and `og-images`.
3. Scale the queue to 0. The API still answers, and `Www1694QueueMetricsMissing` fires after 15 minutes.
4. Scale both back.
