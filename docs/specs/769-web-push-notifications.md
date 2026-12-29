# Web push notifications (#769)

Part of the "Notification delivery" milestone. Extends the
[notification proof of concept](adder-notification-poc.md) and the
[chat delivery queue](810-chat-delivery-queue.md) with a channel that needs no third-party account.

## Requirements

- **R1** A person connects, tests and disconnects browser notifications from the Channels card. Connecting sends a real push, and the browser is stored only if its push service accepts it.
- **R2** Every grid event can go to web push. Its column shows once any browser of that identity is connected.
- **R3** Deliveries retry with a growing delay, park after 8 failures, and can be retried by their owner. Connecting a browser also retries the parked ones.
- **R4** Disconnecting a browser or switching an event off cancels the unsent jobs. A browser is stored encrypted, and no push address, key or message is logged or shown on the queue dashboard.
- **R5** A subscription that its push service reports as expired or revoked (404 or 410) is removed with its unsent jobs.
- **R6** One subscription per browser and governance identity. Each browser of an identity receives each notice.
- **R7** A push carries a title, a short text and one link on this site, nothing else.
- **R8** Copy exists in all six languages. The notification itself uses the recipient's language.
- **R9** Works where the browser supports push: Chrome, Edge, Firefox, Safari on macOS, and the installed web app on iOS 16.4 or later. Elsewhere the card says what to do instead.

## Contract

- **Setting**: `NOTIFICATION_VAPID_PRIVATE_KEY`, a base64url P-256 private key. The public key is derived from it, and the VAPID subject is `NOTIFICATION_SITE_ORIGIN`. Without both, the channel is off.
- **Device ID**: SHA-256 of the push endpoint, in hex. The browser computes the same value to recognise itself. It is not a secret, because an endpoint cannot be guessed from it.
- **`notification_push_link`** (`recipient`, `subscription_id`, `sealed`, `created_at`), keyed by recipient and device. `sealed` holds the endpoint and keys, encrypted with AES-256-GCM under a key derived from the VAPID private key and bound to the device ID.
- **`notification_push_job`** has the shape of the other chat queues, but is unique per recipient, notice and device.
- **Status**, `GET /voting-center/push`: adds `publicKey` and `devices` to the common fields.
- **`POST /voting-center/push/browser/connect`** takes `subscription`; **`/test`** and **`/disconnect`** take `device`. All carry the expected role and credential. `POST /voting-center/push/retry` and `/unlink` work as for other channels; `/unlink` removes every browser. There is no `/link`.
- **Payload**: JSON `{ title, body, url? }`. `url` is a path on this site.
- **Queue**: `push-messages`, every 5 seconds.

## Security

- The server posts only to the push services of Google, Mozilla, Microsoft and Apple, over HTTPS on the default port, and follows no redirect. Any other endpoint is refused, so a subscription cannot point the server at an internal address.
- The service worker opens only links on its own origin, in a tab that already shows the page if there is one. Since #895 it also answers failed page requests with an offline page and keeps static files, but never a page, an API answer or a push message; see [offline page and updates](895-offline-page-and-updates.md).
- Replacing the VAPID key disconnects every browser: the old subscriptions can be neither read nor used, and are removed at their next message.

## Limits kept

- At most 10 browsers per identity. Connecting another removes the one connected longest ago.
- Disconnecting keeps the browser's own subscription, because another role on the same browser may use it. The server forgets it, so nothing more is sent.
- A push service accepting a message does not prove that the device showed it. System settings such as Focus can still hide it, and the setup says so.
- If a browser replaces its subscription by itself, the old one is removed and the person connects again.
- A push service that rate-limits us pauses the whole channel, as for the other channels.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R4, R6 | `backend/src/notifications/push-notifications.sql.spec.ts` |
| R1, R9 | `frontend/src/tests/hooks/browserPush.test.ts`, `frontend/src/tests/components/ChatNotifications.push.test.tsx` |
| R2 | `backend/src/notifications/push-notifications.sql.spec.ts`, `frontend/src/tests/hooks/chatChannelRegistry.test.ts` |
| R3, R5 | `queue-backend/src/notifications/push.worker.sql.spec.ts` |
| R4, R7 | `backend/src/notifications/web-push.spec.ts` |
| R7 | `frontend/src/tests/lib/pushWorker.test.ts` |
| R8 | `frontend/src/tests/hooks/chatChannelRegistry.test.ts` and the message catalogue guards |
