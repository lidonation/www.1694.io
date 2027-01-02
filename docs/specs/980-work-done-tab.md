# The Work done tab (#980)

An enacted treasury withdrawal has two tabs on its page: **What it asks for** and **Work done**. The second one answers "the money was approved, so what happened?" It lists the milestones that were agreed and, apart from them, the public work in the code linked to the action. The layout is prototype B ("Promises") of the Work done canvas.

## Requirements

- **R1 Tabs.** Only an enacted treasury withdrawal has the tabs. Every other action keeps the single card. "What it asks for" opens first, and its text is always in the page.
- **R2 Address.** Work done is at `/cardano-governance-actions/<id>/work`, with its own title, description and share image. Search engines list only the action's own page. Changing tab changes the address without loading the page again. An action without tabs sends `/work` to its own page.
- **R3 Read on opening.** The code work is requested when the tab opens, and not before.
- **R4 Milestone bar.** A bar shows what is paid, paused and not yet paid. Each currency has its own bar, with exact amounts. A milestone that also pays some ada beside a token is in the token's bar, and the ada is written under it. A milestone that was replaced is not counted.
- **R5 Milestones.** Below it, a list opens one milestone at a time: what was agreed, handed in and decided, and the transaction. A milestone is named by its number and the start of its first criterion. Its date is "Can be paid from", never a due date. The state comes from `milestoneState()`, as on the rest of the page.
- **R6 One list.** The treasury card keeps its totals. Its list of milestones is replaced with a link to the tab.
- **R7 Commits.** A chart shows the commits of each week since enactment, marks the weeks in which the open milestone had an event, and has the totals beside it.
- **R8 Finished and still open.** One panel has the issues closed, pull requests merged and releases, with a search. The other has the open issues that changed last.
- **R9 No claim about milestones.** Nothing says which milestone a piece of code belongs to, so the page never counts work under one, and says so.
- **R10 Reading GitHub.** The daily `github-activity` job also reads issues, pull requests and releases: number, title, address, state and dates. It does this only for a repository linked by name to an enacted treasury withdrawal. No author is requested or saved ([R7 of #888](888-github-activity.md)). A failed read keeps the last copy.
- **R11 API.** `GET /governance-actions/:id/work` returns the linked repositories, whether each link is suggested or confirmed, the weekly commits, the totals and lists, and the date of each reading. A link to a whole organisation does not count. The API starts no reading.
- **R12 Two years.** At most the last two years are kept and shown, from enactment when that is later. The page says so when it leaves out earlier work.
- **R13 Missing states.**

  | State | What the tab shows |
  | --- | --- |
  | No linked code | The milestones, and that no code is linked yet |
  | No tracked milestones | The code, and the reason that `TrackingUnavailable` gives |
  | Neither, and it is known that no milestones are published | One sentence. The tab stays |
  | Milestones that could not be read, or that are not tracked here | That they are not available, never that none are published |
  | Not read yet, or out of date | That it is, never a zero |
  | A suggested link | That nobody has checked it yet |
  | A repository shared with other entities | That its work is not all theirs |

- **R14 Their own progress page.** A team's tracker is linked, never copied. The address is kept with the entity's reviewed work records, for now only the Leios tracker for *IO: Consensus Initiative*.
- **R15 Access.** All text is in six languages. The tab works by keyboard, at 390 px, in light and dark, and the chart has its figures as text.

## API

`GET /governance-actions/:id/work` takes the same IDs as `GET /governance-actions/:id`. It answers `404` for an unknown action and for any action that is not an enacted treasury withdrawal, and `503` when the chain data or the date of enactment cannot be read. The shape is in [`action-work.contract.ts`](../../backend/src/governance-actions/action-work.contract.ts).

- `since` is the first day that counts. `shortened` is true when that is later than enactment.
- `repositories[].read` is null until the daily job has read the repository far enough back. Such a repository is in no total.
- `work` is null when no repository was read.
- A link counts when it names the action itself, or a proposal whose record names the action.

## Tables

Migration `1798848000000-GithubRepositoryWork`:

- **`github_repository_work`**: one row per repository that was read, with `read_at`, `first_day` and `daily_commits`, one number for each day (UTC) from `first_day` to the day of the reading. Days, because each action starts counting on its own.
- **`github_work_items`**: its open issues, and the issues closed, pull requests merged and releases published since `first_day`.
- **`entity_work_links`** gains `progress_name` and `progress_url`, both or neither.

## Choices

- **Accordion at every width.** The prototype puts the open milestone beside the list on a wide screen. A list that opens in place reads the same at 390 and 1440 px, and keeps the keyboard order and the reading order the same.
- **The milestone that opens first** is the one that changed last.
- **Shared repositories count** in the totals, with a note. Leaving them out would show zero for most of the node's work.
- **Every closed issue counts as closed**, whatever reason was given. GitHub's reasons are not used consistently.
- **Whole lists.** The answer has everything finished since `since`, so the search covers all of it. Only the latest open issues are sent, with the full count.
- **The linked repositories are read before the yearly activity.** That activity uses most of GitHub's hourly limit, and would otherwise leave nothing for them. What the limit cuts off is read first on the next day.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R3 | `frontend/src/tests/components/GovernanceActionFullText.test.tsx`, `GovernanceActionTabs.test.tsx` |
| R2 | `frontend/src/tests/app/governanceActionRoutes.test.tsx`, `queue-backend/src/og-images/types/governance-action-work.spec.ts`, `watch/governance-action.watch.spec.ts` |
| R4, R5, R7–R9, R13, R14 | `frontend/src/tests/components/WorkDone.test.tsx`, `frontend/src/tests/lib/milestoneTotals.test.ts` |
| R6 | `frontend/src/tests/components/budget/TreasuryTracking.test.tsx` |
| R10, R12 | `queue-backend/src/github-activity/github-activity.spec.ts` |
| R11, R12, R13, R14 | `backend/src/governance-actions/action-work.sql.spec.ts` |
| R15 | `frontend/src/tests/i18n`, `frontend/cypress/e2e/GovernanceActions/workDone.cases.ts` at 390 and 1440 px |
