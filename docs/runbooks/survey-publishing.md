# Action survey publishing

The `survey-publisher` queue job publishes action surveys on chain every 5 minutes
and pays from the platform wallet ([spec](../specs/gateway-action-surveys.md#r5-publisher-and-its-stored-batches),
#809). It runs wherever `VOTING_CENTER_WALLET_SECRET` names the wallet Secret; there
is no separate switch. The backend uses the same Secret for sponsored fees and team
votes.

## First deploy on a network

Releases up to v2.50.0 publish from the backend, and two publishers must never run
together: they keep their batch in memory, where the queue cannot see it. While no
batch is stored in the database, the queue's first runs wait out one batch lifetime
(300 slots, about 5 minutes), which covers a normal rollout. A backend built from `dev`
since #808 stores its batches, so the queue sees them and publishes without that wait.

1. Deploy, then check that no backend pod of the earlier release is left:
   `kubectl -n <namespace> get pods -l service=backend`. If one is still running
   5 minutes after the new queue pods started, pause the **Survey publishing** queue
   on [queues.1694.io](https://queues.1694.io) until it is gone, plus 5 minutes.
2. Follow the next runs there. A published batch shows
   `{ "txHash": "…", "surveys": <count> }`. Check that the transaction is on chain
   and that the backend logs no `Submitted survey definitions`.

## Read a run

| Result | Meaning |
| --- | --- |
| `txHash`, `surveys` | Submitted, or already known to the network |
| `skipped: no-wallet` | The queue pods have no platform wallet key |
| `skipped: nothing-due` | Every open action has its survey, or is not ready for one yet |
| `skipped: batch-in-flight` | The last batch can still land, or a first run is waiting out one from an older release |
| `skipped: epoch-ending` | Too close to the epoch boundary; the next run publishes |
| `stuck: <count>` | Surveys that landed but the gateway does not count. They are never paid for again; a person must look |

A failed job names the cause. It is not retried: the next scheduled run looks at
the chain again first. One failed run is enough to raise `Www1694QueueJobsFailed`; it
needs a person only if the next runs fail too. After a failed submission the batch may
still land, so runs skip with `batch-in-flight` for about 5 minutes.

## Stop or roll back

Pause the **Survey publishing** queue on the dashboard; resume it to start again.
While it is paused, expect `Www1694QueueLag` and `Www1694RecurringJobOverdue`
([alerts](../queue-dashboard.md#alerts)): silence both for this queue until you resume it.
Removing the wallet Secret name also stops it, but stops sponsored fees and team
votes too.

A release that publishes from the backend does so only with
`VOTING_CENTER_SURVEY_PUBLISH_ENABLED` set to `true`. That variable is deleted, so
rolling back leaves publishing off.
