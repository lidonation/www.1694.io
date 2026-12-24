# Email notifications (#768)

Email is a personal channel beside Telegram, Discord and Signal: the same events, preferences, queue and retries, sent through the [mail transport](812-mail-queue.md) that entity mail uses.

## Requirements

- **R1** The owner types an address on the Channels card. A single-use link, valid for 24 hours, confirms it. Only a confirmed address receives notifications.
- **R2** The card verifies live, sends a test and disconnects, like Discord.
- **R3** Every event in the preference grid can go to email. Email becomes a column once connected.
- **R4** One message per notice, or one daily summary.
- **R5** Every message carries an RFC 8058 one-click unsubscribe and a link that does the same.
- **R6** Delivery retries, parks after eight attempts, and the owner can retry it.
- **R7** Disconnecting, or switching an event off, cancels unsent mail. No token or signing key is stored or logged in plain text.
- **R8** A bounce or a complaint disconnects the address and stops it from being connected again.
- **R9** All copy, on the site and in the messages, is in the six languages.

## Connecting

| Route | Who may call it | Does |
| --- | --- | --- |
| `GET /voting-center/email` | the verified role | Status, `address`, `pendingAddress`, `daily`, `disabled` |
| `POST /voting-center/email/{link,test,retry,unlink}` | the verified role | As on the other channels; `link` also takes `address` |
| `POST /notification-email/daily` | the verified role | Switches the daily summary |
| `POST /notification-email/confirm` | whoever holds the token | Connects the address |
| `POST /notification-email/unsubscribe` | whoever holds the token | The page's button |
| `POST /notification-email/unsubscribe/<token>` | whoever holds the token | One-click, posted by the mailbox provider |
| `POST /notification-email/events` | Mailtrap, by signature | Bounces and complaints |

- Links in messages open `/notifications/email` with the token in the URL fragment, so it reaches no access log or referrer. Mail scanners open links, so nothing changes until the person presses the button. No session is needed: the mail may be read on another device.
- The database keeps the SHA-256 of the confirmation token. Changing the address keeps the old one until the new one is confirmed. The daily notification clean-up deletes addresses nobody confirmed in time.
- An unsubscribe token is an ID for that person and address, and its HMAC. The ID is the same if they connect the address again, so old messages keep a working link. It stops mail to that address for every role that uses it: the others would bring the same notices to the same mailbox. It can only switch email off, does not expire, and works while notifications are switched off. RFC 8058 needs it in the URL, so it is the one token that can appear in a proxy's access log.
- Confirmations are limited to one a minute and five a day for each person and for each address, and 100 an hour for the whole site. One that could not be sent does not count.

`link` answers 400 for something that is not an address, 422 for one that is blocked or that the mail server refused, 429 over a limit, 502 when the mail server is out of reach and 503 while email is off.

## Sending

The `email-messages` queue runs every 10 seconds. Its [results](810-chat-delivery-queue.md#results) are those of the other channels. A claim lasts 120 seconds, because an SMTP session takes longer than a chat request.

**Daily summary.** At 09:00 UTC everything queued before then goes out in one message. A summary is a job of its own (`event = 'digest'`) that the messages point at with `digest_id`, so it retries and parks as one, and a message cancelled before a retry drops out of it. It writes out 50 notices and counts the rest. Going back to single messages sends what was waiting in a last summary.

**Bounces.** Mailtrap reports `bounce`, `spam` and `unsubscribe`. The address is disconnected from every role that uses it, its unsent mail is deleted and a keyed hash of it is blocked. A soft bounce is left to Mailtrap, which retries it. The mail account is shared with other products, so reports about addresses we never wrote to are ignored. An address disconnected before its report arrives is still blocked: its sent messages, and for a day its confirmation, show that we wrote to it.

## Configuration

Email is off until all of these hold; a partial configuration queues nothing.

| Setting | Read by | From |
| --- | --- | --- |
| `CLAIM_MAIL_SMTP_*`, `CLAIM_MAIL_FROM_ADDRESS` | backend, queue | [Claim mail Secret](../claim-mail.md) |
| `NOTIFICATION_SITE_ORIGIN`, `NOTIFICATION_API_ORIGIN` | backend, queue | The chart |
| `NOTIFICATION_EMAIL_SECRET` | backend, queue | `www-1694-notifications-<network>`; 32 characters or more |
| `NOTIFICATION_EMAIL_WEBHOOK_SECRET` | backend | The same Secret; Mailtrap's signing secret |

Changing `NOTIFICATION_EMAIL_SECRET` breaks the unsubscribe links in mail already sent and forgets which addresses are blocked, so keep it stable. The [runbook](../runbooks/email-notifications.md) has the steps.

## Limits kept

- A crash after the mail server accepts a message and before its row is saved sends it again, with the same Message-ID.
- Mailtrap's sandbox reports no bounces, so on Preview only a signed test request exercises that path.

## Rollout

The migration only adds tables. Queue pods of the previous version ignore the new channel.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R2, R5, R7, R8 | `backend/src/notifications/email-notifications.sql.spec.ts` |
| R3 | `email-notifications.sql.spec.ts`, `frontend/src/tests/components/NotificationPreferenceGrid.test.tsx` |
| R4, R5, R6 | `queue-backend/src/notifications/email.worker.sql.spec.ts` |
| R5 (headers on the wire) | `queue-backend/src/mail/entity-mail-transport.spec.ts` |
| R1, R2, R4, R8 in the browser | `frontend/src/tests/components/ChatNotifications.test.tsx`, `EmailLinkPage.test.tsx` |
| R9 | `frontend/src/tests/hooks/chatChannelRegistry.test.ts` and the catalogue checks |
| Configuration | `ci/tests/chart-adder-notifications.test.sh` |
