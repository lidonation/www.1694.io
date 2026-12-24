# DRep epoch report (#785)

After an epoch closes, each signed-in DRep gets one report on every channel they left on:
how their delegators and voting power moved, how they voted, and which open actions still
need their vote.

## Requirements

- **R1** One report per DRep per epoch, from a queue job with a cursor per DRep. Restarts and
  several workers never repeat one.
- **R2** Sent only when the closed epoch's figures are final.
- **R3** Delegators: net change, how many joined, how many left.
- **R4** Voting power and its change, in short ₳ form with a sign.
- **R5** The largest delegation gained and lost, when above ₳100,000.
- **R6** Open actions: how many, how many have no vote from this DRep, and each of those with
  its epochs left and a link, soonest to close first.
- **R7** Activity: actions voted on in the epoch, and the share of the actions open then that
  have a vote.
- **R8** Rank by voting power, compared with the last report.
- **R9** One link to the DRep's page.
- **R10** Event `epoch-report`: DReps only, every channel, on by default, switchable.
- **R11** Chat messages fit Telegram and Discord; the inbox gets the full version.
- **R12** All six languages.
- **R13** A quiet epoch is one sentence.

## When an epoch is final

The job runs every 15 minutes and reports the newest epoch for which both hold:

1. The gateway's verified delegation history reaches past the epoch's end
   (`coverage.through_epoch` of `dreps/{id}/delegations`).
2. The next epoch's voting power is on record (`voting_power_epoch` of `drep-directory`).

The second holds minutes after a boundary. The first does not: the history is signed once a
day (Mainnet 03:17, Preview 03:47 UTC) at 2,160 blocks, about 12 hours, below the tip. A
Mainnet report therefore arrives about 30 hours after the boundary, on the second day of the
new epoch, and a Preview report during the second epoch after the one it covers. The ticket
asks for final figures and for "roughly an hour"; both are not possible while joined, left and
largest delegation come from verified history, so final figures win. A history signed more
often makes the reports earlier without a change here.

Until then a run succeeds with `waiting` counting the DReps not told yet.

## Figures

| Figure | Gateway route |
| --- | --- |
| Joined, left, largest | `dreps/{id}/delegations`, the closed epoch only |
| Voting power | `dreps/{id}/history`, the closed epoch and the next |
| Votes and waiting actions | `votes?voter=`, back to the oldest action that matters |
| Open actions | `proposals?status=voting_open`; the epoch's own from the shared action list |
| Rank | `drep-directory` pages in voting-power order, first 1,000 registered DReps |

- An epoch's voting power row is what the epoch **opens** with. Power after epoch N is row N+1
  and its change is against row N, which matches the delegators who moved during N.
- `delegation-count`, `delegation-movements` and `delegation-stake`, which the ticket names,
  hold totals for all DReps together, so they cannot say anything about one DRep.
- A figure that could not be read is left out, never shown as zero. A failed read of anything
  but the rank holds that DRep's report for the next run and fails the job.
- An action has a vote only while the ledger counts one (`counted` in the `votes` answer). A
  DRep that retired and registered again is told those actions are waiting, since their earlier
  votes were dropped.
- An action counts as open in an epoch from the epoch it was submitted in, through its
  expiration, until the epoch it was ratified, dropped, expired or enacted in.

## Cursor

`notification_drep_epoch_cursor(drep_id, through_epoch, rank)`. A new DRep starts at the last
closed epoch, so the first report covers the epoch open when they signed in. The cursor moves in
the transaction that writes the notice, under `NOTIFICATION_LOCK`. After a gap only the newest
final epoch is told. A DRep who is no longer registered is moved on without a report. One with
every channel off is skipped, and gets the newest report when a channel is switched on.

## Wording

`NoticeContent` gains `lines` (facts under the message) and `items` (a list that may be cut).
The inbox stores up to 10 waiting actions. A chat gets up to 5, fewer when the text would pass
1,900 characters, then "See all" with the number left out, linking to the Voting Center.

## Tests

- `queue-backend/src/notices/drep-epoch-facts.spec.ts`: the figures and their edge cases.
- `queue-backend/src/notices/drep-epoch-reports.sql.spec.ts` (real PostgreSQL): once per epoch,
  waiting, gaps, two workers, one DRep failing, channels.
- `backend/src/notifications/voting-center-notices.spec.ts`, `notice-content.spec.ts`: wording,
  signs, quiet epochs, six languages, chat lengths.
- `frontend/src/tests/components/`: the settings toggle and the report in the inbox.
