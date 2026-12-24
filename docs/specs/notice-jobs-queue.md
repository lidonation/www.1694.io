# Vote, action, poll and delegation notices in the queue (#811)

Part of the "Recurring jobs in the queue" milestone, after #806 and #807. The timers that
decide who is told about something ran in every backend process. They are now jobs in
`queue-backend/src/notices/`. Sending the chat messages stays in the backend until #810.

## Requirements

- **R1** Code both apps need (the notification lock, the notice writer, the gateway readers) is
  shared through `packages/governance-core`, not copied. Survey and gateway rules come from
  `packages/action-surveys` (#809).
- **R2** These timers run in the queue: followed votes, delegated votes, action and poll
  notices, DRep delegation notices and the hourly vote notifications.
- **R3** The hourly vote notifications write one notification per person per vote, also after a
  crash or when two runs overlap.
- **R4** The Adder webhook stays in the backend and only stores the vote.
- **R5** Removing notifications older than 90 days is its own daily job.
- **R6** A run that did not do its work fails its job. When only some votes, actions or DReps
  fail, the run finishes the others and then fails with the counts. Nothing new, or notices
  switched off, is a success.
- **R7** Job data, results and errors hold counts and reasons only.

## Jobs

| Queue | Runs | Switch | Result |
| --- | --- | --- | --- |
| `followed-vote-notices` | every 15 s | `adder-notifications` | `votes` |
| `delegated-vote-notices` | every 15 s | `adder-notifications` | `votes`, `late` |
| `drep-reply-notices` ([#773](773-drep-reply-notices.md)) | every 15 s | `adder-notifications` | `replies`, `late` |
| `governance-action-notices` | every 5 min | `adder-notifications` | `actions`, `polls` |
| `drep-delegation-notices` | every 15 min | `adder-notifications` | `dreps`, `notices` |
| `drep-epoch-reports` ([#785](785-drep-epoch-report.md)) | every 15 min | `adder-notifications` | `reports`, `waiting` |
| `vote-inbox-notices` | hourly | none | `votes`, `notices` |
| `notification-cleanup` | daily, 03:40 | none | `removed` |

Each has its own queue, so a slow gateway read in one never delays another. A failed notice
run is not retried: the next scheduled run picks up whatever it left.

## Failures

`NoticeJob` turns every failure into a short reason: an HTTP status, a time-out, a database
error code, an error class, or one of this app's own phrases. An error's own text is never
stored, because a gateway error can carry a stake address. A partly failed run reads
`2 held (status 503: 2); done (votes: 5, late: 0)`.

Held work includes a vote the gateway has not indexed yet when its rationale is needed, a poll
the gateway has not indexed yet, a delegator whose DRep could not be read, and a person whose
votes could not be read for a reminder.
Names and titles are decoration: without them a notice uses IDs, and the run succeeds.

## Hourly vote notifications

- A run reads the new votes and each signer's current DRep with no lock held. It then writes
  the notifications and the watermark (`notification_vote_watermark`) in one transaction.
- `notification."voteKey"` holds `<vote tx>:<action>:<DRep>` and is unique per recipient.
  `dedupeKey` is not used, because the inbox tells signer notifications from Voting Center
  notices by whether it is set.
- When a signer's DRep cannot be read, the others are notified, the watermark stays and the run
  fails. The next run reads the same votes and adds only the missing notifications.
- Vote rows the job cannot read are counted and fail the run; the readable ones go out. A page
  with no readable row stops the run before anything is written.

## Rollout

The backend migration `VoteNotificationKeys` runs before the new queue pods start, while old
backend pods are still serving. A check constraint refuses a `proposalVote` notification without
a `voteKey`, and the old watermark table is gone, so an old pod's hourly run stops without
writing. The other jobs claim their work with the same rows and lock as the old timers, so old
and new can overlap. Votes newer than the old watermark come from an old run that did not
finish: the migration removes their notifications and the first queue run writes them again.

The queue pods get the site address and the Telegram, Discord and Signal settings
(`chart/templates/_notice-env.tpl`). They already hold the platform wallet key for survey
publishing (#809); the notice jobs only hash it, to tell platform surveys from other polls. The
webhook secrets stay with the backend.

## Tests

- `queue-backend/src/notices/*.sql.spec.ts` (real PostgreSQL): every notice type, two runs at
  once, gateway outages, partial failures and their counts, a run that stops halfway, and the old
  release writing beside the new one.
- `queue-backend/src/notices/notice-job.spec.ts`: switched off, and reasons without personal data.
- `backend/src/notifications/adder-notifications.sql.spec.ts`: the webhook only stores votes.
- `ci/tests/chart-*.test.sh`: which pods get which settings.
