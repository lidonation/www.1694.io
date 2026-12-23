# Governance action notices and chat delivery for every notice

Extends [Voting Center notice delivery](587-voting-center-notices.md) and the
[Adder notification POC](adder-notification-poc.md). The settings grid listed "A new
governance action opens" and "An action closes soon and you have not responded", but no
producer created those notices, and Telegram and Discord carried only followed-DRep votes.

## Requirements

- R1: When a governance action opens, every known DRep gets "New action to vote on", once.
  When the action has a Stakeholder survey a delegator can answer, every known delegator
  gets "New action to answer", once. A survey published after the action opened is
  announced when it appears.
- R2: When an action's final epoch starts, every known DRep who has not voted on it and,
  for actions with a survey, every known delegator who has not answered it gets "Closes in
  under one epoch". When less than 24 hours are left, the same people get "Closes in under
  a day". If the producer first sees an action already in its final day, only the final-day
  reminder is sent. A DRep or delegator whose record cannot be read is not reminded: the
  notice must never wrongly say "you have not voted". When no record can be read at all,
  no reminder is recorded and the next run retries; new-action
  announcements still go out.
- R3: Every Voting Center notice is also queued for Telegram and Discord when the recipient
  linked that chat and did not switch the event off for it. Chat jobs are independent of
  the inbox preference, are unique per recipient and notice, and are dropped unsent when
  the notice is rolled back, the chat is unlinked or relinked, or the event is switched off
  for that chat.
- R4: The preference grid lists every notice: followed DRep votes, the delegated DRep's
  votes, DRep replies, new actions, deadlines, plus the 1694.io-only notices: a note hidden
  by moderation, a reported note reviewed, and sponsored transactions used up. Every event
  can go to every channel. The inbox stays always on for the three 1694.io-only notices: it
  is shown checked and cannot be changed, while their chats can be switched off.
- R5: Chat messages link to the site on the deployment's own origin
  (`NOTIFICATION_SITE_ORIGIN`: `https://preview.1694.io` on Preview, `https://www.1694.io`
  on Mainnet). Telegram gets plain text; Discord gets Markdown with the link's embed
  suppressed. Without a valid HTTPS origin, site links are left out of chat messages.

- R6: When a standalone CIP-179 poll is published (valid, not cancelled, not linked to an
  action, not one of the platform's own action surveys, and still open), every known
  identity whose role the poll asks to answer gets "New poll to answer", once, linking to
  the poll. A poll naming no roles asks every role. Grid row: "A new poll you can answer
  opens" (`new-poll`), on every channel, for DReps, delegators, SPOs and committee members.

## Polls

The poll path reads the gateway's verified `surveys/activity` feed filtered to
`kind=poll_published` (newest first, the last ten days) and each poll's survey detail.
It runs only while the
`activity-feed-cip179` runtime setting is on (baseline `CIP179_FEED_ACTIVITY`), the same
switch that lets Pulse read that feed. Each poll is recorded once in
`notification_action_receipt` (stage `poll`, keyed by the survey reference), with the same
silent first run as actions. A poll the gateway has not indexed yet is asked about again on
the next run; a poll that does not qualify is recorded without a notice. Roles map from
CIP-179 codes: DRep to `drep`, Stakeholder to `delegator`, stake pool to `spo`, committee
member to `committee`.

Adder could deliver CIP-179 metadata (`input.transaction` carries all metadata labels), but
it cannot filter by label, so it would stream every transaction, and it does not check survey
validity or eligibility. Requested upstream as
[blinklabs-io/adder#1018](https://github.com/blinklabs-io/adder/issues/1018).

## Known identities

A verified governance identity is recorded in `notification_recipient` whenever it reads
its inbox (the bell), at most once an hour. Nobody is registered from a request parameter.
Action notices go only to recorded DReps and delegators with a valid DRep ID or stake
address.

## Producer

`GovernanceActionNotices` runs every five minutes as a queue job
([notice jobs](notice-jobs-queue.md)), behind the `adder-notifications` pause switch. It reads the gateway tip epoch, the open actions, the
Stakeholder survey assignments and the current epoch's end. A pure planner decides which
stage each action is due:

| Stage | Notice | Recipients |
|-------|--------|------------|
| `opened` | `GovActionIndexed` | DReps |
| `survey` | `SurveySettled` | delegators |
| `final-epoch` | `EpochStarted` | DReps who have not voted, delegators who have not answered |
| `final-day` | `ActionFinalDay` | same |

Each stage is recorded in `notification_action_receipt` in the same transaction as its
notices, under the shared notification lock, so concurrent processes produce it once. The
first run records every action and survey already open without notifying, so switching the
producer on does not announce the backlog; reminders for those actions are still sent. A
sentinel receipt marks that first run. Votes are read with the DRep queue's gateway reader
and answers with the delegator record's CIP-179 reader, only when a reminder is due.

Chat delivery keeps the POC limit of one job per channel every five seconds per process,
so announcing an action to many linked recipients takes minutes.

## Verification

- `queue-backend/src/notices/action-notice-plan.spec.ts`: every stage, first run,
  missed epoch reminder, closed actions, and an exhaustive check that no recorded stage is
  planned and none twice.
- `queue-backend/src/notices/governance-action-notices.sql.spec.ts` (real PostgreSQL):
  chat fan-out per channel and preference, always-on inbox, per-event cancellation,
  rollback, delivery of a notice job, registration, the action producer end to end, and
  polls (asked roles only, skipped kinds, not-yet-indexed retry, feed switch).
- `src/notifications/voting-center-notices.spec.ts`: the final-day notice and chat text.
- `frontend/src/tests/components/NotificationPreferenceGrid.test.tsx`: always-on cells.
- `ci/tests/chart-adder-notifications.test.sh`: `NOTIFICATION_SITE_ORIGIN` per network.
