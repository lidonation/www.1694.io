# Chat messages sent by the queue (#810)

Part of the "Recurring jobs in the queue" milestone, after #806 and #807. Extends the
[notification proof of concept](adder-notification-poc.md).

## Requirements

- **R1** The queue pods send Telegram, Discord and Signal messages and read Signal replies. The backend runs no timer for them.
- **R2** Linking, status, retry, test messages and the Telegram webhook stay in the backend. Code both apps need is in `packages/notifications`.
- **R3** The database tables stay the record of what is owed. A queue job carries no data; it only triggers a run and reports its counts.
- **R4** After a rate limit, no pod sends on that channel until the delay has passed, whether a message was already waiting or arrives later.
- **R5** One process at a time reads the Signal inbox, under the existing database lock.
- **R6** A job fails when the provider, the Signal daemon or the database cannot be reached, or when a message uses up its last attempt. The rest of the batch is tried first. BullMQ attempts are 1.
- **R7** A rate limit, nothing due, a switched-off channel and missing credentials are successes with the reason in the result.
- **R8** Job data, results and errors hold no chat ID, account ID, message text or token.
- **R9** The queue pods get the credentials they send with, and the backend keeps its own.

## Queues

| Queue | Runs every | Does |
| --- | --- | --- |
| `telegram-messages` | 5 s | Sends one batch of Telegram messages |
| `discord-messages` | 5 s | Sends one batch of Discord messages |
| `signal-messages` | 5 s | Sends one batch of Signal messages |
| `signal-replies` | 3 s | Reads replies and links the accounts that sent a code |

Each has its own queue so that a slow or failing channel never holds up another.

## Results

A run that sent something, or tried to:

- `sent`: accepted by the provider.
- `retrying`: refused, or the provider could not be reached; tried again later.
- `parked`: used up its last attempt. The owner can retry it from notification settings.
- `unreachable`: how many of `retrying` and `parked` could not reach the provider.
- `returned`: handed back untried, with `reason` when the channel was rate-limited or switched off.

A Signal replies run counts `read`, `linked`, `notLinked` (the database failed), `unconfirmed` (linked, but the confirmation was refused or could not be sent) and `held` (linked during a rate limit, so no confirmation is sent; the site shows the link). `notLinked` and `unconfirmed` fail the job.

A run that had nothing to do returns `{ "skipped": "<reason>" }`: `switched-off`, `not-configured`, `rate-limited`, `nothing-due`, or `busy` when another process held the shared lock. The next run follows within seconds.

A provider answering with a 5xx status counts as out of reach. So does a signal-cli reply saying that it cannot reach Signal. A database error shows only its code, because its text can quote a row.

## Rate limits

`notification_chat_pause` holds the time each channel is paused until. A claim checks it in the same transaction that leases messages, so two pods cannot disagree. A shorter delay never cuts a longer one short. Messages keep their own due time and their attempt. A rate-limited Signal confirmation starts the same pause.

## Limits kept

- A send that the provider accepted just before a crash or a lost database connection can be sent twice.
- signal-cli removes replies as it hands them over. A crash between reading and linking loses them, and the person asks for a new code.

## Rollout

The migration only adds a table. During a deploy, old backend pods and new queue pods may run together: both claim messages in the database, so neither sends the other's. Rolling back the backend brings its timers back, which is safe for the same reason.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R3, R8 | `queue-backend/src/notifications/chat.workers.sql.spec.ts` |
| R2 | `backend/src/notifications/{adder,discord,signal}-notifications.sql.spec.ts` |
| R4 | `queue-backend/src/notifications/chat-delivery.sql.spec.ts`, `chat.workers.sql.spec.ts` |
| R5, R6, R7 | `queue-backend/src/notifications/chat.workers.sql.spec.ts`, `backend/src/notifications/signal.spec.ts` |
| R9 | `ci/tests/chart-adder-notifications.test.sh`, `ci/tests/chart-runtime-config.test.sh` |
