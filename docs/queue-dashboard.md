# Queue dashboard and alerts

[queues.1694.io](https://queues.1694.io) shows every queue of the queue-backend behind staff sign-in. For each job it shows when it last ran (Completed), when it runs next (Delayed) and what failed (Failed, with the error). A job switched off in settings completes with `{ "skipped": "<reason>" }`.

Everyone with dashboard access sees job data, progress, results and errors. Keep them to counts and internal IDs: never an email address, chat ID, message text, token or key.

To add a queue, follow the [spec](specs/queue-dashboard-alerts.md#adding-a-queue).

## Metrics

The queue-backend serves Prometheus text at `GET /metrics` (port 9999). Every replica reads the same figures from Redis, so take `max`, never `sum`.

| Metric | Meaning |
| --- | --- |
| `queue_jobs{queue,state}` | Jobs waiting, active, delayed and failed |
| `queue_failed_total{queue}` | Jobs that failed every attempt |
| `queue_lag_seconds{queue}` | How long the oldest due job has waited to start; an overdue delayed job counts, so a stopped worker shows here |
| `recurring_job_last_success_timestamp_seconds{queue,schedule}` | When the recurring job last succeeded, or was first watched if it never has |
| `recurring_job_longest_gap_seconds{queue,schedule}` | Longest time its schedule leaves between two runs |

## Alerts

`chart/templates/queue.monitoring.yaml` scrapes the metrics with a PodMonitor and alerts through rancher-monitoring (`queue.monitoring.enabled`, on by default).

| Alert | Fires when | First look |
| --- | --- | --- |
| `Www1694QueueJobsFailed` | A job on the queue failed every attempt in the last 30 min | Failed tab of the queue: the job's error |
| `Www1694QueueLag` | The oldest due job has waited over 30 min, for 15 min | Is the queue paused? Then worker logs and pod status |
| `Www1694RecurringJobOverdue` | A recurring job has not succeeded for two of its longest scheduled gaps plus 15 min | Failed and Delayed tabs of the queue. No delayed job means its schedule is gone: restart the queue-backend to register it again |
| `Www1694QueueMetricsMissing` | No replica answered `/metrics` for 15 min | queue-backend pods and Redis |
