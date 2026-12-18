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

## Known identities

A verified governance identity is recorded in `notification_recipient` whenever it reads
its inbox (the bell), at most once an hour. Nobody is registered from a request parameter.
Action notices go only to recorded DReps and delegators with a valid DRep ID or stake
address.

## Producer

`GovernanceActionNotices` runs every five minutes in each backend process, behind the
`adder-notifications` pause switch. It reads the gateway tip epoch, the open actions, the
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

- `src/governance-action-notices/action-notice-plan.spec.ts`: every stage, first run,
  missed epoch reminder, closed actions, and an exhaustive check that no recorded stage is
  planned and none twice.
- `src/governance-action-notices/governance-action-notices.sql.spec.ts` (real PostgreSQL):
  chat fan-out per channel and preference, always-on inbox, per-event cancellation,
  rollback, delivery of a notice job, registration, and the producer end to end.
- `src/notifications/voting-center-notices.spec.ts`: the final-day notice and chat text.
- `frontend/src/tests/components/NotificationPreferenceGrid.test.tsx`: always-on cells.
- `ci/tests/chart-adder-notifications.test.sh`: `NOTIFICATION_SITE_ORIGIN` per network.
