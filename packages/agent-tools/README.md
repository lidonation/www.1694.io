# agent-tools

The one catalogue of tools that 1694.io offers to AI agents. A tool is defined here once, and each adapter serves it as it is: one for the browser and one for the network (MCP). The rules come from [the spec](../../docs/specs/agent-tools-webmcp-mcp.md).

Nothing here knows about React, NestJS or an agent protocol. The package imports only `zod`, from the app that uses it, and the API's own filters from `packages/governance-core`.

## Files

- `activity-tools.ts`: `get_activity` and `get_project_status`.
- `budget-tools.ts`: `list_budget_proposals` and `get_budget_proposal`.
- `catalogue.ts`: the list of tools, and their schemas as JSON Schema. `browserCatalogue` adds `open_page`.
- `constitution-tools.ts`: `get_constitution` and `get_cip1694_history`.
- `drep-tools.ts`: `list_dreps`, `get_drep` and `get_drep_votes`.
- `early-treasury-tool.ts`: `get_early_treasury_payments`.
- `entity-tools.ts`: `list_entities` and `get_entity`.
- `funding-group-tool.ts`: `get_funding_group`.
- `governance-action-tools.ts`: `list_governance_actions`, `get_governance_action` and `get_action_votes`.
- `mcp-limits.ts`: the limits of the MCP server, for the server and the page about it.
- `note-tools.ts`: `list_notes` and `get_note`.
- `search-tool.ts`: `search`.
- `search.ts`: how each model is searched by name. The site's own search uses it too, so it must not import the catalogue.
- `stats-tool.ts`: `get_governance_stats`.
- `survey-tools.ts`: `list_surveys` and `get_survey`.
- `tool.ts`: what a tool is (`defineTool`) and how a call runs (`runTool`). `roomIn` counts the characters a result has left, and `fillWithText` shares them between long texts.
- `voter-tool.ts`: `get_voter`.
- `open-page-tool.ts`: `open_page`, for browsers only.
- `public-fetcher.ts`: the anonymous `GET` client. A tool has no other way to read.
- `fields.ts`: shared fields: page address, ada amounts, DRep names, cut text. `cutText` counts escaped characters, so the text takes at most its limit in the result.
- `paging.ts`: shared input and output fields of lists.
- `rationale-text.ts`: the author's text in a vote rationale file, including the parts of a CIP-136 one. The site uses it too.
- `tool-error.ts`: the ways a read can fail.
- `catalogue-rules.ts`: the checks the tests run on every tool. Adapters do not load it.

## Tools

| Tool                          | Answers                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `search`                      | Which DReps, governance actions, budget proposals, surveys, entities or MBOs go by a name. |
| `list_dreps`                  | Which DReps there are, by voting power or live stake.                                      |
| `get_drep`                    | Who a DRep is, how often it votes and how often it publishes a rationale.                  |
| `get_drep_votes`              | How a DRep voted, five actions per page.                                                   |
| `list_governance_actions`     | Which governance actions there are, by type and status, five per page.                     |
| `get_governance_action`       | What an action asks for, its status and epochs, and its votes against the thresholds.      |
| `get_action_votes`            | Who voted on an action, how and why, three votes per page.                                 |
| `list_budget_proposals`       | Which budget proposals and grants a funding round has, four per page.                      |
| `get_budget_proposal`         | What a budget proposal asks for, how the DReps voted on it off chain and how far it got.   |
| `list_entities`               | Who asked for treasury funds, and what all programs awarded each, per currency.            |
| `get_entity`                  | What one of them was awarded and paid, what for, and its Project Catalyst funding.         |
| `get_funding_group`           | Which groups run Cardano funding, or one group with the figures of one round.              |
| `list_surveys`                | Which surveys or GovTool polls there are, and whether their results are final.             |
| `get_survey`                  | What a survey asks, and what each role answered.                                           |
| `list_notes`                  | Which notes DReps share with everyone, five per page.                                      |
| `get_note`                    | What one of those notes says, and who wrote it.                                            |
| `get_voter`                   | Which DRep one voter delegates to now, and its earlier choices.                            |
| `get_constitution`            | What the constitution in force says, one section at a time and word for word.              |
| `get_cip1694_history`         | What was said in the GitHub discussion of CIP-1694, four comments per page.                |
| `get_activity`                | What happened lately: votes, delegations, notes, surveys, ballots and donations.           |
| `get_governance_stats`        | The headline figures of one analytics page, with its latest epochs.                        |
| `get_early_treasury_payments` | What left the treasury and the reserves before DReps could vote, five entries per page.    |
| `get_project_status`          | How the development of 1694.io itself is going.                                            |
| `open_page`                   | Nothing: it takes the person to the page of one record. Browsers only.                     |

- `get_entity` gives the overview, or one page of a `section`. The old address of a merged entity leads to the current one, and `entity` then differs from the input.
- Rows of the entity and group tools have no room for their links either, so the descriptions say how to build them.
- An amount that is not known has `unknown` with the reason, never 0. `leavesOutActions` counts the actions an amount leaves out because another entity received them too. Catalyst amounts in ada and USD are never added up.
- An entity that runs funding rounds itself has no amounts or proposals here; `groups` names its group for `get_funding_group` and `list_budget_proposals`.
- The `record` section names the changes it may show. Entries about claims, managers, wallets and reviews stay out, and so does a new kind of entry until it is added to that list. Hidden entries still count in `total`.
- `get_funding_group` sorts the figures of a round: known ones in `figures`, ones nobody published or imported in `notKnown`, and ones that could not be read now in `unavailable`. `sources` says where they were copied from and when. `stale` marks an open round whose record is overdue for an update. `roundsLeftOut` counts the rounds the list had no room for. An unknown group or round is refused.
- `search` takes one match of each model in turn until the result is full. `more` says that a model has further matches; name that `model` to get them. A model that could not be read has an `error` and no `hits`. When every model fails, the call fails.
- `get_drep` still answers when only the participation or the rationale figure cannot be read. `unavailable` names the missing figure.
- `rationales` in `get_drep` counts a rationale only when its file could be read and matches the chain. `hasRationale` in `get_drep_votes` only says that the vote links to one, so the two can differ.
- The budget tools read data that 1694.io copies from Intersect and Ekklesia, not from the chain. `freshness` says where a round came from, when it was copied, whether the copy is final and whether it is overdue. Without it the call fails.
- The API answers an unknown group or round with the default one. `list_budget_proposals` refuses it instead and names the known ones, without the groups that have no funding rounds.
- `polls` in `get_budget_proposal` has the Ekklesia ballot result, the GovTool poll, or both. It is empty when there is no poll; `unavailable` names `polls` when one could not be read. The voters in the GovTool answer are never passed on.
- A row in `list_budget_proposals` has no room for its link, so the description says how to build it. The `#` in the ID of an on-chain proposal has to be written as `%23`, or the address leads nowhere. `get_budget_proposal` links to its own page and says how to build the link of the governance action.
- The number of comments is only in the proposal list, so `get_budget_proposal` finds its row there by title.
- `get_survey` gives as many whole questions as fit, and `next` names the question to go on from. A question with too many options keeps those with the most answers and counts the rest in `optionsLeftOut`. The author of a survey sets the number of options, up to billions, so never build one entry for each.
- `results` in the survey tools is `partial` until the roles have been checked after the close, `sealed` while the answers are encrypted, and `none` for a survey whose answers do not count. `get_survey` adds the reason, and reads no tally for the last two.
- Survey figures count answers. The page shows them weighted by stake first, which the description says. Who answered is never passed on.
- The titles of Voting Center polls are in a file outside the chain, so the API cannot search them. The description of `list_surveys` says so.
- `list_notes` and `get_note` check the audience of a note themselves, so a private or delegator-only note stays out even if the API were to send it. `get_note` answers "not found" for both.
- `open_page` takes a record type and an ID, and refuses an address. It reads the record first, so an unknown or private one is "not found" and the person stays where they are. `open-page-tool.ts` only finds the address; `useShowPage` in the frontend opens it.
- `open_page` answers once the new page is shown. The page of a governance action has its own root layout, so it loads as a new document, which ends the call. The call therefore answers on `pagehide`. In a tab of its own, Chrome 159 drops that answer and reports the call as completed with the structured data of the new page, or with nothing, which the description explains. In a frame the answer arrives; without it the call fails with an `AbortError`.
- With unsaved changes, `open_page` shows the site's own warning and answers at once that the page was not opened. The person can still choose to leave.
- The votes route answers 503 for a DRep that does not exist, so `get_drep_votes` then reads the DRep's record to tell "not found" from an outage.
- A row in `get_drep_votes` has no room for its action's link, so the description says how to build it. It also says that `totals` leaves out open actions and those that closed while the DRep was not registered: the list keeps both, so the two differ. Without both, agents in the pilot (#850) searched again for the link and reported the totals as a contradiction.
- `list_governance_actions` takes `type`, `status` and `sort` from `governanceActionsQuerySchema`, so a new value reaches agents by itself. That file must not import NestJS.
- The list calls an action `expired` only until the chain removes it, about one epoch later, and `dropped` from then on. Its record still says `expired`, so the two tools can differ. Both schemas say so.
- A row in `list_governance_actions` has no room for its link either, so the description says how to build it.
- The title search misses actions whose title the chain index does not hold. The input says that no match proves nothing.
- `withdrawalAda` is the sum requested. The API's `awarded` is 0 until the action is enacted.
- The committee counts of `get_governance_action` come from the API's `cast`, which leaves out members who had lost their seat, as the site does. `notCounted` marks DRep votes from before the Plomin hard fork, when the chain did not count them.
- `counts` in `get_action_votes` has everyone who voted. `votes` in `get_governance_action` has only the votes the chain counts, so it leaves out a DRep that retired since. On 26 December 2026 the two differed for 130 of the 158 Mainnet actions compared. Both schemas say so.
- The votes route answers with an empty list when it does not know the committee's members. `get_action_votes` turns that into an error that points to the totals. The API needs the settings in [committee epoch state](../../docs/specs/committee-epoch-state.md) to know them; on 26 December 2026 it knew them on Preview and for no action on Mainnet.
- `get_action_votes` reads the rationale file of each vote on the page, through the API, which checks it against the chain. One that cannot be read has `rationale: "unavailable"`. The API reads only files that a DRep's vote links to, so most pools and committee members have `rationale: "linked"`, without text. With one voter named in `query`, their rationale gets all the room.
- `get_voter` takes a stake address and nothing else, because voters are never listed or searched. It leaves out the voter's balance: the spec does not expose wallet balances.
- A mistyped address, or one of another network, is an `invalid_input` error that says so. An address the chain has never seen is `not_found`. `unavailable` in the result names `delegation` or `history` when only that part could not be read.
- `get_constitution` reads only the version that the ledger says is in force, and fails when that is not known. `matchesChain` is false when the text differs from its hash on chain. The text is split into pages instead of cut, so an agent can quote all of it.
- `get_activity` has no page number: `nextCursor` continues after the last event that fits. Raw events hold delegators' stake addresses, which are never passed on. `unavailable` says that delegations are missing from the list. The API answers an unknown DRep or action with an empty list, so the tool then reads its record to tell "not found" from "no events". An automatic option gets delegations only: the API would add survey responses of other people.
- `get_governance_stats` reads each figure as its analytics page does: at the last epoch of the page's default period, or at the newest settled one. `statsTool.test.tsx` renders the page's figures next to the tool's, so change both together. A figure the page shows as a dash is null. One that does not apply, such as a median without any enacted action, is left out.
- `now` in the `dreps` topic comes from `/misc/metrics`, which is refreshed within the epoch. The other figures are per epoch, so the two can differ.
- `get_early_treasury_payments` reads the site's own route, so its totals are those of the page. With an `id` it gives one entry with what each source says. The route also has the wallets of the large transfers; the tool never names that field, so they stay out.

## Add a tool

1. Define it with `defineTool` and add it to `catalogue`. A record type with a new page also needs an entry in `open-page-tool.ts`. Its input refuses fields it does not declare.
2. In `read`, name only the response fields you need. Read public routes only, never one on the spec's "Never exposed" list. The fetcher cannot tell the difference. For a DRep's name, spread `drepNameSource` into the response schema, so an unverified name is never reported as verified.
3. In `project`, build the result. Include `url` from `pageUrl()`. Shorten long text with `cutText()`, or let several texts share the room left with `fillWithText()`.
4. Set `untrustedContent: true` when the result can hold text written by people outside the team. Only `get_governance_stats`, `get_project_status` and `open_page` cannot.
5. Record a real API response as a fixture and test the result against it.

`frontend/src/tests/agentTools/catalogue.test.ts` rejects a tool that breaks the naming, schema, page address or ada rules.

## Run a tool

    const fetcher = createPublicFetcher({ apiUrl, signal });
    const outcome = await runTool(tool, input, { fetcher, siteUrl });

Create a fetcher for each call and give it that call's abort signal. `apiUrl` is absolute, and `siteUrl` includes the page language (`https://www.1694.io/en`).

| Outcome     | Meaning                                                                                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ok`        | `result` holds the declared fields, at most 1,500 characters of compact JSON. An empty list is `ok`.                                                            |
| `not_found` | The API answered 404.                                                                                                                                           |
| `error`     | The input is invalid, or the read failed, timed out, was malformed or is too long. `retryAfterSeconds` is set when the API gives it, and `message` says it too. |

A cancelled call rejects with the abort reason. So does a bug in a tool.

## In the browser

`BrowserAgentTools` in the frontend's root layout looks for WebMCP, asks `/api/agent-tools` whether the live `agent-tools` setting is on, and only then loads `frontend/src/lib/browserAgentTools.ts` and the catalogue. That file holds everything that differs between Chrome's trial and the WebMCP draft. It registers all tools or none, and registers them again when the page language changes.

To see the tools locally, set `AGENT_TOOLS_ENABLED=true` for the frontend. Then open the site in Chrome 149 or later with `chrome://flags/#enable-webmcp-testing` on, and run `await document.modelContext.getTools()` in the console.

## Over the network (MCP)

`POST /mcp` in the backend (`backend/src/mcp`) offers `catalogue` to agents outside a browser, with the names, descriptions and schemas as they are.

- It reads the public API of its own pod over HTTP, without the caller's cookie or authorization header.
- `untrustedContent` becomes `openWorldHint`, the nearest hint MCP has.
- A failed call has `isError` and the same message the browser gives. A bug in a tool gives a general message and is logged.
- It answers the current protocol, 2026-07-28, and clients that still speak a version from 2024 or 2025. There are no sessions in either case, so any pod can answer.
- One request holds one message, at most 100 KB. A list of messages, which only version 2025-03-26 has, is refused: it would get around a limit on requests.
- Each client has a limit, each call ends after 20 seconds, and calls are counted without their input ([limits and usage](../../docs/specs/agent-tools-webmcp-mcp.md#limits-and-usage)).
- Nothing can subscribe to changes, because the list of tools changes only with a release.

To try it locally, start the backend with `MCP_SERVER_ENABLED=true`, a `JWT_SECRET` and a Redis, and run `claude mcp add --transport http 1694 http://localhost:8000/mcp`.

## Do agents choose the right tool?

After you add a tool, or change a name or description, add a question and run [the check](../../backend/test/agent-tool-choice/README.md) by hand. It asks an agent questions with known answers and shows which tools it used. A test fails when a tool has no question.

## How the apps get it

The frontend imports these files directly. `/packages` has no `node_modules`, so `frontend/tsconfig.json` and `frontend/vitest.config.mts` point `zod` at the frontend's copy. A new file, or a new import from `packages/governance-core`, needs a `COPY` line in `frontend/Dockerfile` and a mount in `docker-compose.yaml`; `sharedBackendContract.test.ts` fails without them.

The backend compiles its own copy: `scripts/sync-shared-packages.mjs` puts all of `src` in `backend/src/mcp/agent-tools`, so a new file needs no extra line there. It also points the imports from `packages/governance-core` at the backend's copy of that package.
