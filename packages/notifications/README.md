# notifications

What the `backend` and `queue-backend` both need to write to people on Telegram, Discord,
Signal and email: the channel registry, links and owed messages (`ChatLinks`), notice wording, locks,
and the Discord, Signal and email clients.

The backend links accounts, reports status, sends test messages and queues what is owed. The
queue-backend sends it and reads Signal replies (`queue-backend/src/notifications/`). See the
[spec](../../docs/specs/810-chat-delivery-queue.md).

`scripts/sync-shared-packages.mjs` copies `src/` into each app at `src/notifications/shared/`
and adds the translated wording from `frontend/messages/`; edit it here. Its tests run in the
backend (`backend/src/notifications/`).
