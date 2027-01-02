# Recurring jobs

Every job runs in `queue-backend`. The [queue dashboard](queue-dashboard.md) shows each run, and
[alerts](queue-dashboard.md#alerts) fire when a job fails, waits too long or stops succeeding.
Times are UTC.

## When a job fails

1. Open the queue on [queues.1694.io](https://queues.1694.io) and read the error in its Failed tab.
2. Most errors name what was out of reach: the gateway, the database, Redis, a chat provider or the
   mail server. Fix that; the next run does the work. Jobs keep what they still owe in the database or
   find it again, so there is nothing to replay unless the tables below say so.
3. If a job is overdue but shows no failure, look at the Delayed tab. No delayed job means its schedule
   is gone: restart the queue-backend to register it again.

If the queue pods are down, the API keeps answering from what the jobs last saved.

## Notices and messages

| Queue | Runs | Does | When it fails |
| --- | --- | --- | --- |
| `followed-vote-notices` | every 15 s | Tells people when a DRep they follow votes | Next run continues ([spec](specs/notice-jobs-queue.md#failures)) |
| `delegated-vote-notices` | every 15 s | Tells delegators when their DRep votes | Next run continues |
| `drep-reply-notices` | every 15 s | Tells delegators when their DRep replies to their answer | Next run continues. A reply older than 24 hours is not told ([spec](specs/773-drep-reply-notices.md)) |
| `governance-action-notices` | every 5 min | Announces new actions and polls, and actions about to close | Next run continues |
| `drep-delegation-notices` | every 15 min | Tells DReps when delegators arrive or leave | Next run continues |
| `drep-epoch-reports` | every 15 min | Sends each DRep a report once an epoch has closed | Next run sends the missing reports ([spec](specs/785-drep-epoch-report.md)) |
| `vote-inbox-notices` | hourly | Adds votes to the inbox of signed-in delegators | Next run adds only what is missing |
| `notification-cleanup` | daily, 03:40 | Removes notifications older than 90 days and unconfirmed email addresses | Next run removes them |
| `telegram-messages` | every 5 s | Sends Telegram messages | [Chat messages](queue-dashboard.md#chat-messages) |
| `discord-messages` | every 5 s | Sends Discord messages | [Chat messages](queue-dashboard.md#chat-messages) |
| `signal-messages` | every 5 s | Sends Signal messages | [Signal runbook](runbooks/signal-notifications.md) |
| `push-messages` | every 5 s | Sends browser notifications | [Web push runbook](runbooks/web-push-notifications.md) |
| `signal-replies` | every 3 s | Links the Signal accounts that sent a code | [Signal runbook](runbooks/signal-notifications.md) |
| `email-messages` | every 10 s | Sends notification emails and daily summaries | [Email runbook](runbooks/email-notifications.md) |
| `entity-mail` | every 30 s | Sends entity emails | [Emails](queue-dashboard.md#emails) |
| `feedback-mail` | every 30 s | Sends feedback confirmations and updates | [Emails](queue-dashboard.md#emails). Failed mail is not sent again |
| `feedback-expiry` | every 30 s | Deletes feedback contact details past their date | Check Postgres: contact details stay until it succeeds |

## Chain and wallet

| Queue | Runs | Does | When it fails |
| --- | --- | --- | --- |
| `survey-publisher` | every 5 min | Publishes action surveys, paid from the platform wallet | [Survey runbook](runbooks/survey-publishing.md) |
| `wallet-link-proof` | every 2 min | Finds the transactions that prove a script wallet link | Check the gateway. Links stay pending until it succeeds |
| `constitution-texts` | every min | Fetches each constitution and checks its hash | Check the IPFS gateway. The text is tried again after a growing wait |
| `drep-handles` | every min, refreshes daily | Refreshes the list of DRep handles | Check the Handle API. Tried again after 10 minutes; the old list serves for up to 2 days |
| `drep-names` | every 15 min | Recovers DRep names the chain search is missing | Check the gateway. Search keeps the last list for a day ([spec](specs/recovered-drep-names.md)) |
| `treasury-tracking` | every 15 min | Finds the contracts that hold treasury withdrawals, records each payment, return, transfer and pause on them, and checks that each contract balances | Check the Mainnet gateway. What is saved stays whole, and the next run goes on from there. One contract that cannot be read does not stop the others. A Slack alert names a contract that does not balance; its figures stay hidden until a later run balances ([balance check](specs/864-treasury-tracking.md#balance-check)) ([spec](specs/864-treasury-tracking.md#reading-and-rollbacks)) |
| `treasury-sundae` | daily | Reads Sundae's treasury site for links, project text and evidence, and compares its payouts with ours. A Slack alert names each new difference once | Figures are not affected. The last good reading stays, and it tries twice more. If it says that the answer is incomplete or has another form, Sundae changed its site: update [the reader](../queue-backend/src/treasury-sundae/sundae-reading.ts) ([spec](specs/864-treasury-tracking.md#sundaes-site)) |
| `treasury-cache` | hourly | Reads treasury figures ahead of visitors | Check the gateway. Pages read the figures themselves, more slowly |

## Budget

| Queue | Runs | Does | When it fails |
| --- | --- | --- | --- |
| `budget-snapshots` | every min | Publishes the final figures of ended budget cycles | Check Postgres. All figures of a cycle are published, or none |
| `budget-upstream-sync` | hourly | Copies budget cycles and proposals from their source | [Budget season runbook](runbooks/intersect-budget-season.md) |
| `budget-upstream-voters` | after each budget sync | Copies budget votes | [Budget season runbook](runbooks/intersect-budget-season.md) |

## Uploads and limits

| Queue | Runs | Does | When it fails |
| --- | --- | --- | --- |
| `upload-cleanup` | every min | Deletes unused uploads and their files | Check file storage. Files stay until it succeeds |
| `budget-upload-recovery` | every min | Ties images to budget comments whose publishing was interrupted | Check Postgres. The images can be missing from the comment until it succeeds |
| `interaction-rate-cleanup` | hourly | Removes old records of who responded or reacted | Check Postgres. Limits still work |

## Public pages

| Queue | Runs | Does | When it fails |
| --- | --- | --- | --- |
| `sitemap` | hourly, at :25 | Builds the list of pages for search engines | Check the API it reads. The last list keeps serving |
| `project-activity` | at :10 and :40 | Refreshes the figures on the `/roadmap` page | Check GitLab. The last figures keep serving |
| `github-activity` | daily, 04:20, and after each deployment | Reads a year of commits and versions for the GitHub code of entities, and the issues, pull requests and releases of code linked to an [enacted withdrawal](specs/980-work-done-tab.md) | The last figures keep serving, and one repository that fails does not stop the others. If the error names `GITHUB_PUBLIC_READ_TOKEN`, [replace the token](specs/888-github-activity.md#the-token). At GitHub's request limit the run ends without an error and the next one goes on ([spec](specs/888-github-activity.md)) |
| `repository-usage` | hourly, at :50 | Reads from ecosyste.ms which projects use the packages of entities' repositories, each repository once a week | The last figures keep serving, and a repository that fails is tried again the next day. The error names them. At the source's limit the run ends without an error and the next one goes on ([spec](specs/955-repository-reach.md)) |
| `app-leaderboard` | daily, 04:35, and after each deployment | Reads app transactions and ranks from the cardano.org leaderboard | The last figures keep serving. The error names the file and what is wrong with it. If cardano.org changed the file, change the reader ([spec](specs/889-app-leaderboard.md)) |
| `catalyst-proposals` | daily, 05:05, and after each deployment | Saves the Project Catalyst proposals of entities from Catalyst Explorer | The last copy keeps serving, with its date. The error names the reason and the entities. If a reply leaves out a saved proposal every day, [check whether it is really gone](specs/914-saved-catalyst-awards.md#when-a-proposal-is-really-gone) |
| `og-watch` | every 5 min (actions, surveys), every 15 min (DReps, funded entities) | Notices when a share image is out of date | Next run compares again ([spec](specs/813-share-image-watchers.md)) |
| `og-images` | hourly and daily sweeps; clean-up daily, 04:50 | Draws share images and removes replaced ones | [Share images](og-images.md). The old image keeps serving |

## Adding a job

Follow [Adding a queue](specs/queue-dashboard-alerts.md#adding-a-queue), then add a row here.
`ci/tests/backend-timers.test.py` fails when a scheduled queue is missing from this page. Never put a
timer in `backend`: [why, and what checks it](architecture/services.md).
