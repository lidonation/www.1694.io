# Adder notification proof of concept

## Scope

Signed-in governance users can subscribe to DRep vote notices in the notification widget. The proof of concept ingests Adder governance and rollback events, writes an on-site notice, and optionally sends it to a Telegram account the user has verified. Subscriptions are owned by the verified governance role and credential, not by an arbitrary caller-supplied recipient. Only explicitly selected DReps and destinations are notified.

## Safety and behavior

- Input is accepted only from a configured authenticated Adder webhook. Validate network and payload. Duplicate input must not create duplicate notices or external sends.
- Store enough chain position and event identity to handle a rollback and replay. Do not claim exactly-once Telegram delivery: a timeout after the remote service accepts a send can produce a duplicate on retry.
- Persist accepted events and delivery work before acknowledging ingestion; retry transient failures and expose failures. A crash before Adder persists its webhook may still cause a gap; this proof of concept does not promise complete replay across downtime.
- Telegram destinations must be bound by a short-lived one-time bot link, not by accepting an unverified chat ID. Unlinking stops future deliveries.
- Subscription creation, listing and deletion are scoped to the verified session. Validate DRep identifiers; distinguish key and script credentials. Handle signed-out, loading, saving, failure and empty states in the widget.
- Preserve the existing notification inbox behavior, keyboard access and localization practices. The design must not suggest that unsupported channels are active.

## Test cases

1. A DRep vote is parsed from an actual Adder `input.governance` envelope; unrelated voters and malformed data are handled safely.
2. Replayed events do not duplicate notices or delivery jobs. A chain rollback removes or invalidates affected pending notices and permits correct replay.
3. A user can add and remove a valid DRep subscription only for their own verified identity; invalid IDs and unauthenticated requests are rejected.
4. A Telegram connection requires possession of an unexpired, single-use token; another account cannot bind or revoke it. Sends are queued only for subscribed users with a verified destination; failures retry.
5. The notification widget can display, add and remove subscriptions, show operation errors, and preserve inbox behavior, including across session changes.
6. Unit and integration tests cover authentication, idempotency, rollback, account isolation, retries and the widget's main states.

## Deployment assumptions

Adder and Telegram credentials are configured by operators; no secrets are stored in the repository. This proof of concept does not deploy services or configure a live bot. Chain events are not copied as a general-purpose index: only the minimum delivery and rollback metadata needed for user notifications is retained.


## Implementation behavior

The notification widget saves explicitly selected DRep
subscriptions for its verified governance role and credential. Expected identity on all
mutation requests is a stale-screen guard: the verified cookie remains the authority, and
an account/role mismatch is rejected with HTTP 409. Subscription responses include the
identity and the delivery feature flag so disabled delivery is shown as a preview, not live.

The API accepts Adder v0.47.0 `input.governance` and `input.rollback` envelopes. It validates
network, hashes, vote choice, and full key/script DRep identity against the voter hash.
Delivery ID acknowledgement and chain-event projection commit in one PostgreSQL transaction.
The queue job `followed-vote-notices` then writes the subscription inbox notices and chat jobs,
up to 15 seconds later ([notice jobs](notice-jobs-queue.md)). Concurrent subscription changes,
rollback, and claiming an outbound job serialize on one advisory lock. Every holder is a
short database-only transaction; the Telegram request itself runs after the claim commits,
with no transaction, lock, or pooled connection held. Rollback removes notices
and associated jobs after the target, including same-slot competing hashes; reapplication
with a fresh transport ID can create them again. The existing inbox service reads these
notices without a second inbox implementation.

Telegram uses an owner-bound, random, hashed, ten-minute bot-link token. A private-chat
`/start` update consumes it once. Status reports verified connection and pending/failed
delivery counts, without exposing the chat ID. Only a verified destination subscribed to
the event's DRep is queued. The queue-backend sends them ([#810](810-chat-delivery-queue.md)).
Its worker drops jobs whose subscription or destination is
gone, then leases a batch for 30 seconds and counts the attempt at claim time. Unlink and
unsubscribe cancel unsent jobs immediately, without waiting for the worker: a send already
in flight (bounded to five seconds) may still arrive once, and its late result cannot
revive the cancelled job. The attempt number is the claim token, so a result that arrives
after the lease passed to another worker is ignored. A crashed worker's job becomes
claimable again when its lease ends. Transient failures back off exponentially. Eight
unsuccessful attempts park the job; its authenticated owner can retry it, except while a
claim is in flight, which status reports as pending. Successful delivery requires Telegram's `ok: true`.
No external Telegram send has been performed or verified in this work.

### Languages

A notice is stored as `content`: its kind, values and links (`notice-content.ts`). The
wording lives once, under `notificationMenu.notices` in `frontend/messages/*.json`, and
`scripts/sync-shared-packages.mjs` compiles it into the backend, so the inbox and chats
use the same translations. A message change therefore rebuilds the backend image too.

- **Inbox:** worded at read time in the language being browsed, whatever language is saved.
- **Chats:** worded when the job is sent, in `notification_recipient.locale` of the job's
  recipient (one language per role and credential), or English when none is saved. The
  test message and the Signal confirmation follow the same rule.
- **First save:** the browser sends its language with a preference, a followed DRep or a new
  chat link; the API keeps it only when none is saved. Opening the settings page saves
  nothing, and the page says so while messages still arrive in English.
- **Fallback:** `title` and `message` keep the English text. Rows and jobs written before
  `content` existed, and kinds a build does not know, show that text.
- Two identities that share a chat are still told a notice once, in the language of the
  job that is sent.
- DRep names, action titles and reply text stay as written. An untitled action is named by
  its type, translated.

A new kind needs a message in all six catalogs; `notice-content.spec.ts` renders every kind
in every language.

### Configuration contract

Apply the two new migrations after the existing voting-center-notice migration. Leave
`ADDER_NOTIFICATIONS_ENABLED` unset/false until an operator deliberately enables this POC.
When enabled, configure:

- `ADDER_NETWORK_MAGIC`: explicit network magic (Preview is `2`).
- `ADDER_NOTIFICATION_WEBHOOK_SECRET`: high-entropy secret used as the native Adder HTTP
  Basic password, with fixed username `adder`. This is not a bearer-token endpoint.
- `NOTIFICATION_TELEGRAM_BOT_TOKEN` and `NOTIFICATION_TELEGRAM_BOT_USERNAME`.
- `NOTIFICATION_TELEGRAM_WEBHOOK_SECRET`: distinct high-entropy Telegram webhook secret.

Use a single ordered Adder v0.47.0 stream, `format: adder`, durable `state-path`, and a filter
that includes **both** `input.governance` and `input.rollback`. Point its webhook at
`POST /notification-events/adder` with Basic username `adder` and the configured password.
TLS must be verified; do not put credentials in the URL or repository. Durable mode is
required because the receiver requires `X-Adder-Delivery-ID`. Non-durable output does not
supply it. Register the bot webhook with Telegram separately, pointing at
`POST /notification-events/telegram` and using the configured Telegram `secret_token`.
Registration is an operator action and has not been done here.

Relevant authenticated routes:

- `GET/POST /voting-center/subscriptions`, `POST /voting-center/subscriptions/remove`.
  Writes require `{role, credential, drep}`; reads return `{role, credential, enabled, items}`.
- `GET /voting-center/notification-preferences` returns `{role, credential, events}`. Each
  event lists `channels: {site, telegram}`: `true`/`false` is the saved choice (on unless
  switched off) and `null` means the channel cannot carry that event. Only events the
  session's role can receive are listed. `POST` requires `{role, credential, event, channel,
  enabled}` and rejects an unavailable combination with HTTP 400.
- `GET /voting-center/notification-preferences` also returns `locale`, the language saved for
  this role's messages, or `null`. `POST /voting-center/notification-preferences/locale`
  requires `{role, credential, locale}` and accepts only `en`, `de`, `ja`, `sw`, `zh`, `vi`.
- `GET /voting-center/telegram` returns identity, flag, connection state and delivery counts.
- `POST /voting-center/telegram/link`, `/unlink`, `/retry` require `{role, credential}`.
  Creating a link does **not** mean verification succeeded: query status after using the bot.

The two webhook routes bypass browser Origin enforcement only when their respective
authentication header exists; their controllers still fail closed on missing/wrong secrets.
All browser mutations retain Origin and verified-session checks. Webhook bodies are capped
at 512 KiB; an oversized event is refused, not acknowledged silently.

### Hosted rollout (Preview and Mainnet)

The deploy jobs keep delivery off until explicitly opted in. Use protected GitLab
variables scoped to the exact environment and create each Kubernetes Secret through
platform secret management, outside Helm and git. Do not copy credentials across networks.

| GitLab environment | Receiver flag | Feed flag | Start point | Namespace / Secret | Magic | Webhook host | Relay |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `preview` | `PREVIEW_ADDER_NOTIFICATIONS_ENABLED` | `PREVIEW_ADDER_STREAM_ENABLED` | `PREVIEW_ADDER_START_POINT` | `voltaire-preview` / `www-1694-notifications-preview` | `2` | `preview-api.1694.io` | `lidolovelace-test` relay-1 `:3010` |
| `production` | `MAINNET_ADDER_NOTIFICATIONS_ENABLED` | `MAINNET_ADDER_STREAM_ENABLED` | `MAINNET_ADDER_START_POINT` | `voltaire` / `www-1694-notifications-mainnet` | `764824073` | `api.1694.io` | `lidolovelace` relay-1 `:3011` |

Each Secret needs these nonempty keys: `ADDER_NOTIFICATION_WEBHOOK_SECRET`,
`NOTIFICATION_TELEGRAM_BOT_TOKEN`, `NOTIFICATION_TELEGRAM_BOT_USERNAME`, and
`NOTIFICATION_TELEGRAM_WEBHOOK_SECRET`. The backend app container gets all four.
The feed gets only `ADDER_NOTIFICATION_WEBHOOK_SECRET`, as its Basic password.
Kubernetes requires all four keys for an enabled rollout. Verify the values, bot
identity and egress before deploying. Use a separate bot per network, because
Telegram allows one webhook URL per bot.

The feed is the chart's `www-1694-adder` StatefulSet (`chart/templates/statefulset.adder.yaml`):
Adder v0.47.0, pinned by digest, syncing N2N from the network's own 2lovelaces relay.
It filters `input.governance,input.rollback` and posts `format: adder` over verified
TLS to `https://<gateway.api>/notification-events/adder` as user `adder`. Its cursor
(`/state/adder/cursor.sqlite`) and durable delivery queue (`/state/adder/webhook.sqlite`) share
one `ReadWriteOncePod` Longhorn volume, so only one sender ever owns them. The chart
refuses to render the feed without the receiver flag or a `<slot>.<blockhash>` start
point. The start point is used only on the first run. After that the persisted
cursor wins. It has no connection to the shadow `dingo-adder-preview-556` experiment.

1. Provision the network's Secret. Set the receiver flag to `true` and run the
   normal deploy, with the feed flag still unset. Confirm the backend is ready and
   that a signed-in `GET /voting-center/telegram` reports `enabled: true`.
2. Register the bot webhook (`setWebhook` to `https://<api host>/notification-events/telegram`
   with the Secret's `secret_token`). Check `getWebhookInfo` shows no last error.
3. Agree the start point, normally a recent block from the gateway's `/tip`
   (`<abs_slot>.<hash>`). Set the start point and feed flag, then redeploy. The
   feed starts from that block.
4. With an approved internal account, subscribe to a test DRep and link the bot.
   Observe one matching vote in both the inbox and the linked chat. Confirm that a
   replay adds no second inbox entry, and check Adder retries and Telegram failures.
5. Keep Mainnet off until Preview passes and operators approve the feed, starting
   point, Telegram bot and the production limits below. Then repeat steps 1–4 with
   the production variables in the manual production deploy. Smoke-test only with
   an approved internal recipient.
6. To pause one environment's sender, set its feed flag to `false` and redeploy.
   The StatefulSet is removed, and its volume with the cursor and queue stays.
   Re-enabling resumes from the cursor. To turn delivery off entirely, also set the
   receiver flag to `false`. Neither step purges pending work or recalls a message.

### Provenance and delivery limits

The envelope/authentication/transport-ID contract was checked against pinned Adder v0.47.0
[`docs/governance.md`](https://github.com/blinklabs-io/adder/blob/v0.47.0/docs/governance.md),
[`event/rollback.go`](https://github.com/blinklabs-io/adder/blob/v0.47.0/event/rollback.go),
[`output/webhook/webhook.go`](https://github.com/blinklabs-io/adder/blob/v0.47.0/output/webhook/webhook.go), and
[`output/webhook/durable.go`](https://github.com/blinklabs-io/adder/blob/v0.47.0/output/webhook/durable.go).
Transport IDs are persistent queue identity plus queue entry number. Retrying an existing
entry keeps its ID; a newly emitted chain replay gets a new queue entry/ID. Old transport
acknowledgements intentionally survive a rollback so retrying an old delivery cannot
resurrect a fork. Rollback envelopes carry no network field; their network is trusted only
because the endpoint is bound operationally to the single authenticated stream. Do not mix
networks or independently ordered senders into this endpoint/database.

The queue-backend sends one paced batch per channel every five seconds
([#810](810-chat-delivery-queue.md)). The shared lock covers only the claim, never the send,
and a run skips a busy lock rather than exhausting the connection pool. No event-log
retention/pruning, reconciliation scheduler, operator dashboard, confirmation delay, live-node
feed, browser wallet integration check, or deployment is included. Telegram messages already
accepted cannot be recalled after rollback. A remote success followed by a database failure
or timeout may duplicate a send; exactly-once Telegram delivery is not promised. Recovery
across upstream pre-append loss requires the separate replay/reconciliation design in
[the delivery-recovery spec](557-adder-delivery-recovery.md).

### Verification

Run with the repo's Node 26.13.1 runtime. Set `ADDER_TEST_DATABASE_URL` and
`VOTING_FEE_TEST_DATABASE_URL` to a **disposable PostgreSQL database** and execute
`pnpm exec vitest run src/notifications` from `backend/`, and from `queue-backend/` for
delivery. New SQL tests use random isolated
schemas and clean them afterward. They cover atomic acknowledgement failure, concurrent
replay, key/script and role isolation, rollback/reapplication, the existing inbox reader,
single-use/expired/private-chat binding, retry exhaustion/recovery, cancellation and actual
PostgreSQL advisory-lock concurrency. HTTP tests use production Origin/body middleware.
Telegram HTTP delivery is mocked; no bot credentials or approved live recipient were available.


Final backend checks on Node 26.13.1: notification suite **62/62 passing**, including
16 new real-PostgreSQL pipeline tests and four existing SQL inbox tests; backend typecheck
and changed-file ESLint pass. Full backend regression: **2,744 passed, one failed, 377 skipped**.
The lone failure (`analytics.spec.ts`, Preview donation coverage) also fails on clean base
`c76e6a4f0`. Full frontend regression was attempted but exceeded the 240-second command
budget; governance-page failures were separately reproduced on the clean base. This does
not constitute a fully green project suite. Focused notification-widget tests pass (34).
Browser, live-chain and live Telegram checks remain outstanding.

GitNexus shared-module impact checks were LOW for NotificationsModule, session security,
and body-parser setup. New symbols are not indexed. Its change-check connector serves a
different checkout and refused this worktree path; the local staged diff was manually
checked instead. No graph-based clean-diff claim is made.


Notification and Telegram copy is translated for de/ja/sw/zh/vi with unchanged ICU
placeholders. Catalog ICU and English-debt guards pass. The catalog suite has 58 passing
checks and five pre-existing keyset failures: 15 unrelated
`governanceActionDetail.participation` keys are absent in every non-English locale; the
same keys are missing on clean base `c76e6a4f0`. No debt exception or test was weakened.

### Per-event preferences

`notification_preference` stores one row per identity, event and channel that the owner has
changed; no row means on. Every event (`followed-drep-vote`, `delegated-drep-vote`,
`drep-reply`, `new-action`, `deadline`, `note-hidden`, `report-decided`,
`sponsorship-used-up`) can go to the inbox, Telegram, Discord, Signal, [email](768-email-notifications.md) and connected
browsers; see
[governance action notices](governance-action-notices.md). Ingestion and Voting Center notice
delivery skip a recipient who switched the event off for that channel; a notice that was
skipped is not created later if the preference is switched back on. Switching an event off
for a chat cancels that identity's unsent jobs for that event there, under the shared
advisory lock. The inbox is always on for the account and moderation notices (sponsorship
used up, note hidden, report reviewed); their chats can be switched off. The older note and
comment notifications addressed to a site sign-in, not a governance identity, are not covered.

### Where the controls live

The bell popover is the inbox only. It folds a run of unread followed-DRep votes by one DRep
into one expandable row, and an empty inbox with nothing followed offers the DRep the
session delegates to. Channels, followed DReps and the event-by-channel grid are on
`/notifications/settings`. A channel becomes a grid column once it is connected; the
on-site inbox, Telegram, Discord, Signal, email and browser notifications are shown.

### Discord delivery (#754)

Discord is a second personal chat channel for followed-DRep votes. Adder's native `discord`
output only posts to one fixed channel, so 1694 sends to each person itself after the
Adder webhook, exactly like Telegram.

- **Linking.** `POST /voting-center/discord/link` (same `{role, credential}` guard) returns
  an identify-only Discord OAuth2 consent URL, `expiresInSeconds` and an optional server
  `invite`. The `state` is random, stored only as a SHA-256 hash, single-use and valid for
  ten minutes. Discord redirects to `GET /voting-center/discord/callback`; the lax
  governance cookie travels with that top-level navigation, and the link completes only
  when the state was issued to the same identity. The state is spent before the code
  exchange, the access token is revoked after reading the user ID, and only the Discord
  user ID is stored. An unlink that lands during the exchange wins. The callback answers
  with a small no-store HTML page (`default-src 'none'`) and never echoes the state.
- **Delivery.** Telegram's queue moved into a shared `ChatDelivery`, so Discord keeps the
  same lease, attempt-at-claim, backoff, parking after eight attempts, owner retry and
  cancellation on unlink, unsubscribe and preference change. A send opens the bot's DM
  channel and posts the message with `allowed_mentions: {parse: []}`. Discord only lets a
  bot DM people who share a server with it, so the UI asks people to join the configured
  server first; a refused DM backs off and eventually parks like a Telegram failure.
- **Configuration.** `NOTIFICATION_DISCORD_CLIENT_ID`, `_CLIENT_SECRET`, `_BOT_TOKEN`,
  `_REDIRECT_URI` (https, registered on the Discord application) and optional
  `_INVITE_URL` (discord.gg or discord.com) come from the per-network
  `www-1694-notifications-<network>` Secret as optional keys. Any missing or malformed
  setting leaves Discord off (`enabled: false`, link `503`) without affecting Telegram or
  the inbox. Preview and Mainnet use separate Discord applications, bots and servers.
- **Preferences.** `channels` gains `discord`, available for followed-DRep votes only.
- **Guided setup.** Connecting Discord opens a three-step vertical setup on the settings
  page: connect the account, let the bot reach you, all set. While a consent link is open
  the page polls status every three seconds, so approval in the Discord tab ticks the first
  step off live. Step two offers both ways to share a server with the bot: join the 1694
  server (`invite`) or add the public bot, with no permissions, to a server the person
  already uses (`install`, returned by status and link). `POST /voting-center/discord/test`
  then sends a real test DM and reports `{delivered}`; it needs a linked account (`409`),
  is throttled to one per ten seconds per identity (`429`) and is never queued or retried.
  A connected account can reopen the setup from the row with **Test delivery**.

### Signal delivery (#772)

Signal is a third personal chat channel, sent from a dedicated 1694 number through a
signal-cli JSON-RPC daemon in the cluster (`daemon --http --receive-mode=manual`). Signal
groups and public broadcast are out of scope.

- **Linking.** `POST /voting-center/signal/link` (same `{role, credential}` guard) returns a
  one-time code (`XXXX-XXXX-XXXX-XXXX`, Crockford base32, 80 bits), the 1694 `number`, a
  `https://signal.me/#p/<number>` chat link and `expiresInSeconds` (600). Only the code's
  SHA-256 hash is stored; a new code replaces the previous one. The person sends the code
  to the 1694 number from the Signal account they want alerts on. Every three seconds one
  queue pod (`pg_try_advisory_xact_lock(1694, 772)`) drains the daemon with
  `receive`; a direct message that is exactly one unexpired code links its sender's Signal
  account ID (ACI) and gets a short confirmation. Group messages, other text and expired or
  superseded codes are dropped unread; nothing about them is stored or logged. The phone
  number of the person is never read or kept.
- **Status and live verification.** `GET /voting-center/signal` reports `enabled`,
  `connected`, `consentPending` (a code is waiting), `pending` and `failed`, so the
  Channels card polls until the code arrives, as for Discord. `POST
  /voting-center/signal/test` sends one test message to the linked account, throttled to one
  per ten seconds per identity and channel (shared with Discord).
- **Delivery.** `notification_signal_job` has the shape of the other chat queues, so
  Signal keeps the shared lease, attempt-at-claim, backoff, parking after eight attempts,
  owner retry and cancellation on unlink, relink to another account, unsubscribe and
  preference change. Messages are plain text, like Telegram. Signal publishes no rate
  limits: the channel sends at most four messages a second in batches of 50, and a
  signal-cli rate-limit reply (JSON-RPC error `-5` or a `RATE_LIMIT_FAILURE` result) pauses
  it for the `retryAfterSeconds` it names, or a minute. Request and response bodies are
  never logged; logs name job IDs only.
- **Configuration.** `NOTIFICATION_SIGNAL_RPC_URL` (plain `http(s)` daemon URL) and
  `NOTIFICATION_SIGNAL_NUMBER` (E.164) together turn Signal on; either one missing or
  malformed leaves it off and queues nothing. The chart sets both when `signalCli.enabled`
  is on for a network (`PREVIEW_SIGNAL_ENABLED`, `MAINNET_SIGNAL_ENABLED`). Number
  registration, key backup and re-registration are in the
  [Signal runbook](../runbooks/signal-notifications.md).

### Readable vote messages (#765)

A followed DRep's vote reads like every other notice: "Ada voted Yes on “Treasury
withdrawal”." with an **Open the action** link to `/cardano-governance-actions/<tx>#<index>`.

- The webhook transaction only stores the vote (`notification_adder_vote`, now with
  `voted_at` and `followers_done_at`). DRep names (`gatewayDrepNames`) and action titles
  (`readActionSummaries`) are read afterwards by `VoteLabels`, with no lock held, so a slow
  gateway never holds the shared notification lock.
- `AdderNotifications.notifyFollowers` runs right after a webhook stores a vote and every
  15 seconds for anything left. It claims the votes and writes the inbox notices and chat
  jobs in one transaction, so a vote is told once.
- A name or title that cannot be read falls back to the DRep ID or action ID; the notice
  is not held for it. A reader that throws leaves the votes pending for the next tick.
- Messages go through `followedVoteNotice` and `chatText`. Chat links are absolute on
  `NOTIFICATION_SITE_ORIGIN`, the deployment's own site, so Preview links stay on Preview.
- The inbox folds a DRep's unread votes by the DRep ID and action ID in the notice key,
  returned by the list as `followedDrep` and `followedAction`; messages written before
  this change still fold by their text.
- The migration marks votes stored before it as done, so nothing is re-sent.
