# Outgoing email sent by the queue (#812)

Part of the "Recurring jobs in the queue" milestone, after #806 and #807. The setup and approval
steps stay in [Claim confirmation SMTP](../claim-mail.md) and
[Community feedback email](../feedback-mail.md).

## Requirements

- **R1** The queue pods send entity messages and community feedback mail. The backend runs no timer for them.
- **R2** Every approval check stays as it was: the switches, the approved layout and text versions, the sender address and the SMTP rules. Mail held back before the move is still held back.
- **R3** The database rows stay the record of what is owed, with the same claims and attempt limits. BullMQ attempts are 1. Two pods send one row once.
- **R4** Contact expiry is its own job. It reads no setting, so contact data is deleted on time while mail is off.
- **R5** Claim confirmations, and the confirmation, unsubscribe and webhook routes, stay in the backend. Code both apps need is in `packages/mail`.
- **R6** A job fails when the mail server or the database cannot be reached, or when a message uses up its last attempt. The rest of the batch is tried first.
- **R7** An empty queue, and mail held back by an approval or a switch, succeed with the reason in the result.
- **R8** Job data, results, errors and logs hold no address, message text or token.
- **R9** The queue pods get the SMTP settings, and from the community feedback Secret only the switch and the project. The backend keeps its copies, because its routes read them.

## Queues

| Queue | Runs every | Does |
| --- | --- | --- |
| `entity-mail` | 30 s | Sends up to 10 entity messages |
| `feedback-mail` | 30 s | Sends up to 10 status updates and 10 confirmations, 4 at a time |
| `feedback-expiry` | 30 s | Deletes expired feedback contacts and old mail quota rows |

Each has its own queue, so a slow mail server never delays the clean-up.

## Results

Counts of `entity-mail`:

- `sent`: accepted by the mail server.
- `retrying`: not sent; tried again later.
- `parked`: given up on. The last attempt was used, or the row has no usable address or text. It waits for an operator.
- `unreachable`: how many of `retrying` and `parked` could not reach the mail server.
- `held`: waiting for their text to be approved.

Counts of `feedback-mail`:

- `sent`: accepted by the mail server.
- `refused`: confirmations the server turned down. The person can ask for another.
- `parked`: turned down on the only attempt (a status update) or the fourth (a confirmation).
- `unreachable`: could not reach the mail server. Not sent again, because the server may have accepted them.
- `limited`: confirmations not sent because the address was written to in the last 20 minutes.
- `dropped`: claimed, then not sent because mail was switched off or the person withdrew.

A run with nothing to do returns `{ "skipped": "<reason>" }`: `switched-off`, `layout-not-approved`, `sender-not-approved`, `text-not-approved`, `not-configured` or `nothing-due`.

A refusal is an answer about one message. Everything else counts as out of reach: no connection, a failed sign-in, a refused sender or a server closing the session (421). A database error shows only its code, because its text can quote a row.

## Limits kept

- A crash after the mail server accepts an entity message and before its row is saved sends it again, with the same Message-ID.
- A feedback message claimed just before a crash is lost. A person can ask for another confirmation, but not for a status update.

## Rollout

There is no migration. During a deploy, old backend pods and new queue pods may run together: both claim rows in the database, so nothing is sent twice. Rolling back the backend brings its timers back, which is safe for the same reason.

The digest of every approved text is unchanged, so existing `ENTITY_MAIL_TEXT_APPROVED` values stay valid.

A new channel, such as [notification email](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/768), should send through `packages/mail` in a job of its own.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R3, R4, R6, R7, R8 | `queue-backend/src/mail/mail.workers.sql.spec.ts` |
| R2 | `queue-backend/src/mail/entity-message-delivery.spec.ts`, `mail.workers.sql.spec.ts` |
| R5 | `backend/test/community-feedback.e2e-spec.ts`, `backend/src/entity-claims/claim-mail.service.spec.ts` |
| R6 | `queue-backend/src/mail/entity-mail-transport.spec.ts` |
| R9 | `ci/tests/chart-claim-mail.test.sh`, `ci/tests/community-feedback-env.test.sh` |
