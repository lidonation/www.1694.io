# Queue dashboard and alerts

[queues.1694.io](https://queues.1694.io) shows every queue of the queue-backend behind staff sign-in. For each job it shows when it last ran (Completed), when it runs next (Delayed) and what failed (Failed, with the error). A job switched off in settings completes with `{ "skipped": "<reason>" }`.

Everyone with dashboard access sees job data, progress, results and errors. Keep them to counts and internal IDs: never an email address, chat ID, message text, token or key.

[Recurring jobs](recurring-jobs.md) lists every job, its schedule and what to do when it fails. To add a queue, follow the [spec](specs/queue-dashboard-alerts.md#adding-a-queue).

## Chat messages

Telegram, Discord and Signal each have a queue, and **Signal replies** links accounts. What each count and reason means is in the [spec](specs/810-chat-delivery-queue.md#results). When one fails:

- `could not reach the provider`: the provider, the Signal daemon or the network is down. Messages are tried again by themselves, up to eight times over about 10 minutes. For Signal, see the [runbook](runbooks/signal-notifications.md). For **Browser notifications**, see the [web push runbook](runbooks/web-push-notifications.md).
- `used the last attempt`: that message waits for its owner to retry it from notification settings. If many fail, check the bot token.
- `database error <code>`: check Postgres; the next run tries again.

**Notification emails** works the same way ([spec](specs/768-email-notifications.md)). There the provider is Mailtrap: check the [SMTP settings](claim-mail.md) when it cannot be reached.

## Emails

**Entity emails** and **Feedback emails** send mail, and **Feedback contact clean-up** deletes contact details past their date. What each count and reason means is in the [spec](specs/812-mail-queue.md#results). When one fails:

- `could not reach the mail server`: Mailtrap or the network is down, or the sign-in or sender was refused; check the [SMTP settings](claim-mail.md). Entity emails are tried again by themselves for about 18 hours. Feedback emails are not: the person can ask for another confirmation, but a missed status update stays missed.
- `given up on`: the server turned the message down on its last attempt, or an entity email has no usable address or text. Look at `last_failure_code` in `entity_messages`.
- `database error <code>`: check Postgres; the next run tries again.

## Metrics

The queue-backend serves Prometheus text at `GET /metrics` (port 9999). Every replica reads the same figures from Redis, so take `max`, never `sum`.

| Metric | Meaning |
| --- | --- |
| `queue_jobs{queue,state}` | Jobs waiting, active, delayed and failed |
| `queue_failed_total{queue}` | Jobs that failed every attempt |
| `queue_lag_seconds{queue}` | How long the oldest due job has waited to start; an overdue delayed job counts, so a stopped worker shows here |
| `recurring_job_last_success_timestamp_seconds{queue,schedule}` | When the recurring job last succeeded, or was first watched if it never has |
| `recurring_job_longest_gap_seconds{queue,schedule}` | Longest time its schedule leaves between two runs |
| `mcp_tool_calls_total{tool,outcome}` | Calls of each [MCP tool](specs/agent-tools-webmcp-mcp.md#limits-and-usage) by how they ended |
| `mcp_tool_call_seconds_total{tool}` | Time spent on the calls of each MCP tool |

## Alerts

`chart/templates/queue.monitoring.yaml` scrapes the metrics with a PodMonitor and alerts through rancher-monitoring (`queue.monitoring.enabled`, on by default).

| Alert | Fires when | First look |
| --- | --- | --- |
| `Www1694QueueJobsFailed` | A job on the queue failed every attempt in the last 30 min | Failed tab of the queue: the job's error |
| `Www1694QueueLag` | The oldest due job has waited over 30 min, for 15 min | Is the queue paused? Then worker logs and pod status |
| `Www1694RecurringJobOverdue` | A recurring job has not succeeded for two of its longest scheduled gaps plus 15 min | Failed and Delayed tabs of the queue. No delayed job means its schedule is gone: restart the queue-backend to register it again |
| `Www1694QueueMetricsMissing` | No replica answered `/metrics` for 15 min | queue-backend pods and Redis |
