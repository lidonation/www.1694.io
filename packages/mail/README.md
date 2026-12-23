# mail

What the `backend` and `queue-backend` both need to write emails: the SMTP transport, and the
settings, links and wording of community feedback mail. The entity message contract is in
`packages/governance-core`, where notifications use it too.

The backend records what is owed, sends claim confirmations and answers the confirmation and
unsubscribe links. The queue-backend sends entity messages and feedback mail
(`queue-backend/src/mail/`). See the [spec](../../docs/specs/812-mail-queue.md).

`scripts/sync-shared-packages.mjs` copies `src/` into each app at `src/mail/shared/`; edit it
here.
