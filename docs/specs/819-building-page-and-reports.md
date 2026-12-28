# 1694.io development, in the open, and private reports (#819)

## Requirements

| ID  | Requirement                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Public page at `/[locale]/roadmap` in every language and both themes, linked from the footer                                                                      |
| R2  | Periods 7, 14, 30, 90 days and all time; 90 days is the default; figures follow the period                                                                        |
| R3  | What's new, searchable open work, milestones, pace and opened/closed charts, release checks, latest releases                                                      |
| R4  | Data is read from GitLab with no token; issues not marked `confidential: false` are dropped; internal changes and titles that mention security are left out       |
| R5  | A queue job refreshes the data; visitors never cause a GitLab call; a failed refresh fails its job and keeps the last good copy and its date                      |
| R6  | The page button and the footer button open one side drawer and share one draft; focus returns to the button used                                                  |
| R7  | Two guided questions, an optional page address filled with the current path only, and similar open work                                                           |
| R8  | Reports are confidential issues labelled `bug` or `feature`; creating, finding, counting and events accept both visibilities                                      |
| R9  | Receipts and emails give the number, and a link only once the issue is public; the privacy notice changes; the email never reaches GitLab                         |
| R10 | Hidden field, signed expiring form token, link limit and Turnstile run before anything is saved, sent or counted against the hourly limit                         |
| R11 | If Turnstile is unreachable the draft stays and a retry is offered; the script loads only when the drawer opens; `feedback-intake` still pauses everything        |
| R12 | Footer card: figures, 90-day weekly chart, three latest changes, report totals, report button, page link; works without project data                              |
| R13 | Below the four figures, a Git log shows every day of the chosen period as a calendar and lists every commit of the chosen day in a box that shows about seven and scrolls. It has no period control of its own |

## Project data

`queue-backend/src/project-activity` runs every 30 minutes and once at boot. It
reads issues, merge requests, commits, logged time, releases and pipelines of the public project and
replaces the single `project_activity` row in one statement. The API serves
that row and nothing else:

| Route                                | Content                                  |
| ------------------------------------ | ---------------------------------------- |
| `GET /project-activity`              | everything the page shows                |
| `GET /project-activity/summary`      | the footer card                          |
| `GET /project-activity/work`         | open work, for suggestions in the drawer |
| `GET /project-activity/commits/:day` | one UTC day's commits, newest first      |

Each answers `503` until the first refresh has succeeded.

- **New / Fixed**: merge requests merged into `dev` titled `feat` / `fix`. Everything else is internal.
- **Figures**: new and fixed share one card, their sum with the split below it; hours logged, requests closed and releases follow.
- **Hours logged**: time logged on public issues and merge requests, by the UTC day it was spent and rounded to whole hours for the period. Time on confidential issues is left out. Who logged it is never read.
- **Status**: `status::In Progress`, `status::In Review`, otherwise Planned.
- **Milestones**: active ones of this project, counted from the public issues that carry them. Group milestones are left out. GitLab does not list milestones to signed-out readers.
- **Release checks**: finished push pipelines on `main`, passed or failed.
- **Git log**: commits on `dev`, by the day they were written. Merges, automated releases and titles that mention security are left out, and authors are never stored. The page answer holds only a count for each day; a day's commits are read when it is chosen. The row keeps the last commit read, so a refresh reads only newer ones; if the history of `dev` was rewritten, everything is read again. After a change to what is left out, set `project_activity.commits` to `NULL`, so the next refresh applies it to every commit. The shades start at 1, 5, 20 and 60 commits.
- Days are UTC. Periods are counted back from the refresh date, so an old copy stays consistent with the date shown.

## Page layout

From the `lg` breakpoint the cards stack in two independent columns, so a short
card never leaves a gap beside a tall one. Cards keep their column when content
changes. A card whose content grows or shrinks glides to its new height and the
cards below it follow; with reduced motion the change is immediate.

## Reports

`GET /footer/community-feedback/form` returns `{ token, siteKey }`, or `503`
while intake is paused or Turnstile is not configured. `POST
/footer/community-feedback` checks, in order: the intake switch, the visitor's
limit of 5 a minute, the hidden field, the form token (3 seconds to 2 hours
old), at most 3 links, then Turnstile. Only then is a receipt saved and the
hourly limit counted. A refusal is `422 { code }`; Turnstile being unreachable
is `503 { code: "verification-unavailable" }`.

The visitor's address is not sent to Turnstile's verification endpoint.

## Test cases

See `backend/test/community-feedback.e2e-spec.ts`,
`queue-backend/src/project-activity/project-activity.spec.ts`,
`frontend/src/tests/components/{FooterWithFeedback,Footer,RoadmapPage}.test.tsx`.
