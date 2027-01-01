# Services and background work

| Service | Does | Pods |
| --- | --- | --- |
| `frontend` (Next.js) | Serves the site | 1 on Preview, 2 in production |
| `backend` (NestJS) | Answers API requests and webhooks, and nothing else | 2 on Preview, 1 in production |
| `public-api` (the backend image, `src/public-api/main.js`) | Answers `/v1` for other people's apps, and nothing else | 2 where it is on; off everywhere until #906 |
| `queue-backend` (NestJS, BullMQ) | Runs every [recurring job](../recurring-jobs.md) and the [queue dashboard](../queue-dashboard.md) | 1 on Preview, 2 in production |

PostgreSQL holds what must last. Redis holds queues, shared caches and short locks. Chain data is
read from the gateway and never copied into the database ([spec](../specs/remove-chain-sync.md)),
except the planned [treasury contract tables](../specs/864-treasury-tracking.md#storing-chain-data) and the closed record of [MIR withdrawals](../specs/922-treasury-before-governance.md#stored-and-live-data).

## The backend starts no work by itself

Work in the backend would run once per pod, and a failure would not reach the queue dashboard or its
alerts. `ci/check-backend-timers.py` fails the pipeline when `backend/src`, or a shared package the
backend uses, has:

- `@Cron`, `@Interval`, `@Timeout`, a scheduler package or an `rxjs` `interval` or `timer`;
- a `setInterval` or a start-up hook (`onModuleInit`, `onApplicationBootstrap`) that is not on the
  list in that file.

Two timers are allowed, because each concerns one process only: the refresh of the live settings held
in memory, and the log of handle request counts.

The check cannot see a `setTimeout` that keeps setting itself, or a promise nobody waits for. Both
are fine when a request starts them and they end, such as a cache read again after it expired. Work
that repeats without a request goes in the queue.

## The public API stands apart

`/v1` on the API host goes to the `public-api` pods, and every other path goes to the `backend`. Heavy use
of `/v1` then fills only its own pods. The design and its limits are in the
[spec](../specs/900-public-api-pods.md).

- **Database:** its own pooler and a role that reads only the tables in
  `backend/src/public-api/database-access.ts`. A Job grants that access on each deploy.
- **Routes:** each one is defined once, and `openapi.json` is generated from the definitions. See
  [what `/v1` promises](../specs/901-public-api-contract.md).
- **Redis:** its own small one, `public-api-redis`, which only counts requests. Answers are cached in the pod's
  memory, up to a fixed size.
- **Limits, caching, the off switch and counts:** [spec](../specs/902-public-api-limits.md).
- **Migrations:** none. The pods wait until the backend has applied them.
- **Full:** a `503` with `Retry-After`. The site's own routes have no such limit.
- **Sign-in:** none. Any website may read `/v1`, and cookies are dropped.

To run it locally, build the backend and start `node src/public-api/main.js` in `dist`, with
`CARDANO_NETWORK`, `CARDANO_API_URL`, `CARDANO_API_PROJECT_ID`, `CARDANO_DAILY_LIMIT`, the `DATABASE_*` and
`REDIS_*` settings, a `PUBLIC_API_CLIENT_KEY` of 32 characters or more, and `PUBLIC_API_ENABLED=true`.

## Two backend pods

Any request can reach any pod, so nothing a later request needs may live in memory only.

- **Shared:** sessions, sign-in challenges, platform wallet funds, uploads and chat links are in
  PostgreSQL, Redis or file storage.
- **Limits:** the one on `/mcp` is counted in Redis, so it is the same however many pods there are.
- **Per pod, on purpose:** read caches, the limit on handle lookups (60 a minute for each address) and
  the 10-second wait between chat test messages. With two pods, the last two allow up to twice as much.
- **Migrations:** each backend pod runs `src/migrate.js` before it starts. A database lock lets one pod
  apply them while the others wait. A pod that loses the lock's connection stops and starts again.
