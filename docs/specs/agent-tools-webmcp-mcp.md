# Agent tools: WebMCP first, MCP server later

Status: the catalogue package ([README](../../packages/agent-tools/README.md), #845), the browser adapter (#846) and the off switch with the Chrome trial token (#847) exist, with `search` and the three DRep tools (#848), the two governance action tools and `get_action_votes` (#849), the two budget proposal tools (#851), the two entity tools and `get_funding_group` (#852), the survey and note tools (#853), `get_voter` (#854), the constitution, CIP-1694 history, activity, statistics and project status tools (#855), `open_page` (#856), `get_early_treasury_payments` (#931), and the MCP server (#858) with its limits, usage counts and off switch (#859), and the page about it with `llms.txt` (#860). Target: `dev`. Audited on 24 December 2026.

AI agents can read everything 1694.io shows the public, through named tools with typed results. The first release runs in the visitor's browser (WebMCP). The second serves the same tools at a public MCP endpoint. Both use one catalogue.

## What the audit found

- There is no agent surface today: no WebMCP, MCP server, `llms.txt` or OpenAPI document for our own API.
- The backend has 319 route handlers, 180 of them `GET`. Every public model already has an anonymous `GET` route, so WebMCP needs no new backend route.
- Inputs are mostly validated with Zod, and both apps are on Zod 4.6.7, which can produce JSON Schema. Responses are not described centrally, so result schemas must be written.
- Raw responses are far too big. Chrome recommends at most 1,500 characters per tool result. Measured on production:

| Route | Size |
| --- | --- |
| `/project-activity` | 164 KB |
| `/analytics/treasury` | 80 KB |
| `/analytics/delegation` | 74 KB |
| `/dreps?perPage=10` | 65 KB |
| `/actions-proposals` | 45 KB |
| `/funding-groups` | 40 KB |
| `/entities` | 11 KB |
| `/governance-actions` | 6 KB |

- `/notes/*` and `/dreps/:id/activity` return more to a signed-in reader, including private and delegator-only notes. The site's `axiosInstance` always sends the session cookie, so tools must not use it.
- The backend answers 403 to any `POST` without an allowed `Origin` (`session-cookie.ts`). MCP clients outside a browser send none.
- `/voters/x` answered 500 for a malformed identity. Since #854 a malformed identity, or a stake address of another network, is 400, an unknown one is 404 and a gateway outage is 503, so `get_voter` can tell bad input from an outage.
- No general rate limit was found in the backend, only limits on single features. Edge rules at Cloudflare were not checked.

## State of the standards

- **WebMCP is a draft and is changing now.** Chrome's origin trial uses `document.modelContext.registerTool()`. On 14 December the draft moved registration to `window.toolManager` and the description and schemas under `naturalLanguageProperties`, where `outputSchema` is now required. On 23 December it replaced the true/false annotations with `effectHint`, `outputTrustHint` and `audienceHint`, which all default to `unknown`. The adapter must hide both shapes.
- Chrome's trial covers Chrome 149 to 166 and ends on 25 May 2027 at the latest. Edge runs its own trial. Live sites need a token, which can cover all subdomains of a domain.
- **MCP** is stable at revision 2026-07-28. It has no sessions, so any of our pods can answer any request. `@modelcontextprotocol/server` 2.6.0 needs Node 20+ and Zod 4.2+.

## Design

    packages/agent-tools     catalogue: name, description, input and output schema,
                             annotations, read(input, fetcher), projection
      frontend adapter       registers the catalogue with the browser (phase 1)
      backend adapter        serves the catalogue at api.1694.io/mcp (phase 3)

- R1: a tool is defined once. Adapters add no fields, wording or rules.
- R2: tools read only public `GET` routes, through a fetcher passed in by the adapter. The browser fetcher uses `credentials: 'omit'`; the server fetcher forwards no cookie or authorization header. A signed-in visitor gets the same result as anyone else. Build the browser fetcher from `getJson()` in `frontend/src/lib/globalSearch.ts`, which already omits credentials, refuses redirects and times out.
- R3: results are built from an allowlist of fields. A field added to the API never reaches a tool by itself. Payment addresses and full metadata documents are left out.
- R4: a result is at most 1,500 characters. Lists return short rows with the total and next page. Long text is cut, marked as cut, and linked to its page.
- R5: every result carries the canonical page address, and the network, epoch and update time where the API provides them.
- R5a: data that 1694.io copies from another off-chain service says which service, when it was copied and whether the copy is overdue. A budget tool that cannot tell this fails.
- R6: a failed read is a tool error, with a retry time when known. It is never an empty list. In the draft the call rejects with the reason. Chrome 160 replaces the reason of a rejected call with "Tool execution failed", so in Chrome's trial the call returns `{ "error": reason }`, and the output schema given to Chrome declares that as the other possible result.
- R6a: a result made of several reads names the read that failed instead of hiding it: `search` per model, `get_drep` for its participation and rationale figures, `get_action_votes` per rationale, `get_budget_proposal` for its polls, governance action and number of comments, `get_entity` for its Catalyst figures, `get_funding_group` for its rounds and each figure, `get_survey` for its results and wording, `get_note` for the name of its author, `get_voter` for its delegation and history. The call fails when nothing, or not even the record itself, could be read.
- R7: ada amounts are decimal strings with the unit in the field name.
- R8: names follow the [unverified DRep names policy](unverified-drep-names.md): the name plus `verified: false`.
- R9: `open_page` is the only tool that does more than read, so it is not marked read-only: `effectHint: "modifies"` in the draft. Every read tool is marked read-only: `readOnlyHint: true` in Chrome's trial, `effectHint: "none"` in the draft. A tool that can return any text written by people outside the team is also marked as untrusted content: `untrustedContentHint: true`, or `outputTrustHint: "untrusted"`. MCP has no such mark, so there it is `openWorldHint: true`. That covers DRep and voter names, profiles, notes, rationales, proposals, surveys and entities, and also `search`, `get_constitution`, `get_action_votes`, `get_activity` and `get_cip1694_history`, which returns public GitHub comments.
- R10: tool names and descriptions are English and count as a public contract. Renaming one is a breaking change.
- R11: a live setting, `agent-tools`, turns registration off without a deploy. It is off by default, and on in Preview. A change applies from the next page load. While it is off no page sends the `Origin-Trial` header, and the browser asks `/api/agent-tools` before it registers anything; a failed answer counts as off.
- R11a: `open_page` takes a record type and ID, never an address, and keeps the language. It answers once the page has changed. The unsaved changes warning comes first; while it is open the tool reports that the page was not opened, and the person decides.
- R12: tools are not exposed to other origins.
- R13: a browser without WebMCP downloads no part of the catalogue. A browser with both WebMCP shapes gets only the draft one. A page address uses the origin the page was opened on, so links work on Preview.

## Coverage

Phase 1 is `search`, the three DRep tools, the two governance action tools and `get_action_votes`. The rest are phase 2.

| Model | Tools | Source |
| --- | --- | --- |
| DReps, actions, budget proposals, surveys, entities, MBOs | `search` | the site's global search |
| DReps | `list_dreps`, `get_drep`, `get_drep_votes` | `/dreps`, votes, participation, rationale rate |
| Governance actions | `list_governance_actions`, `get_governance_action` | `/governance-actions` |
| On-chain votes on an action | `get_action_votes` | `/proposals/:id/votes`, `/dreps/vote-rationale` |
| Budget proposals and polls | `list_budget_proposals`, `get_budget_proposal` | `/actions-proposals`, poll tally, budget ballot result |
| Funded entities | `list_entities`, `get_entity` | `/entities`, record, proposals, Catalyst |
| MBOs, groups and cycles | `get_funding_group` | `/funding-groups`, cycle summary |
| Surveys | `list_surveys`, `get_survey` | `/surveys`, tally, `/surveys/govtool` |
| Notes | `list_notes`, `get_note` | `/notes/all`, `/notes/:id/single` |
| Voters | `get_voter` | `/voters/:id`, one stake address the person already has; no balance |
| Constitution and CIP-1694 | `get_constitution`, `get_cip1694_history` | `/constitution`, `/cip1694/history` |
| Pulse and analytics | `get_activity`, `get_governance_stats` (by topic) | `/misc/activity`, `/analytics/*`, `/misc/metrics` |
| Treasury payments before governance | `get_early_treasury_payments` | `/analytics/treasury-before-governance` |
| 1694.io roadmap | `get_project_status` | `/project-activity/summary` |
| Navigation | `open_page` (browser only) | site routes |

That is 24 tools. Agents choose worse as the list grows, so phase 2 measures tool choice before all are registered on every page.

**Never exposed by these tools:** sessions and login providers, notifications and their subscriptions, entity claims, managers, wallet links, tie requests, draft details, disputes, review queues, donor names, feedback, everything under `/voting-center` (saved ballots, role votes, teams, rationale drafts, AI connections), lists of voters, delegators or their addresses, wallet balances (`/misc/address/*`, `/misc/stake-addr/*`), and any figure the site itself withholds, such as sentiment that is not public yet.

**Out of scope:** private data and writes. They have [their own spec](861-signed-in-agent-tools.md) (#861): an agent prepares a draft, and the person reviews and signs it.

## Phases

1. **Foundation and WebMCP pilot.** The package, both WebMCP shapes, the `agent-tools` setting, the trial token and 7 tools. Exit: an agent on Preview answers "which open actions has this DRep not voted on" with working links.
2. **Full public coverage.** The other 16 tools and a set of about 30 questions with known answers, to check tool choice.
3. **Public MCP server.** Stateless `POST /mcp` in the backend, read-only and without sign-in. A request without `Origin` is accepted on this route only, and cookies and authorization headers are ignored. A request with an `Origin` that is not allowed still gets 403, as MCP requires. `GET` and `DELETE` on `/mcp` answer 405. Clients that speak a version from 2024 or 2025 are answered too, also without a session, because the SDK does so with the same code. Several messages in one request are refused, so a limit on requests is a limit on calls. It has [limits, usage counts and its own off switch](#limits-and-usage). [A page](#the-page-about-it) says how to connect. `open_page` is left out.
4. **Signed-in tools and writes.** OAuth for MCP and wallet confirmation, at a separate address, so `/mcp` stays anonymous. See the [separate spec](861-signed-in-agent-tools.md).

Phase 3 can start before the WebMCP standard settles, because it depends only on the catalogue.

## Limits and usage

For `/mcp` only (#859).

- **Requests:** 20 in 10 seconds for each client, on all pods together. That is 120 a minute, but not all at once. A client is its IP address, or its /64 network for IPv6. People behind one address share the limit, which includes everyone who uses an agent that calls from its maker's servers. A client over the limit gets 429 with `Retry-After` and the same time in the message.
- **Client address:** `MCP_TRUSTED_PROXIES` lists the hops to trust in `X-Forwarded-For`: Traefik's pods and the Cloudflare ranges (`backend.mcpTrustedProxies` in `chart/values.yaml`). Without it all clients would share one limit. The client is the address Cloudflare saw, whatever the request claims. Agents on Cloudflare Workers all call from one network, so they share one limit.
- **Redis down:** 503, and one warning in the log of each pod. An endpoint without its limit could slow the site down.
- **Size and time:** a request is at most 100 KB. A call ends after 20 seconds, and each read inside it after 8.
- **Off switch:** the live setting `mcp-server`, separate from `agent-tools`. It is off by default and on in Preview. While it is off `/mcp` answers 404.
- **Counts:** calls by outcome, and the time they took, for each tool. The API adds them up in Redis and the queue pods publish them as [metrics](../queue-dashboard.md#metrics). A name that is not in the catalogue counts as `unknown`. Redis forgets them after 90 days without a call; Prometheus keeps the history.
- **Never kept:** questions, inputs, IP addresses. The limit stores a keyed hash of the address for 10 seconds. When a tool breaks, the log gets the type of the error and where it happened, not its message.

To see which tools were used in the last week, and the average time of a call, in Grafana (add `namespace="voltaire"` or `"voltaire-preview"`):

    max by (tool, outcome) (increase(mcp_tool_calls_total[7d]))
    max by (tool) (rate(mcp_tool_call_seconds_total[1h])) / on (tool) sum by (tool) (max by (tool, outcome) (rate(mcp_tool_calls_total[1h])))

## The page about it

`/learn/ai-agents` (#860), linked from the footer, the Sitemap page and `/llms.txt`.

- **From the code, never typed in:** the tool list with the first sentence of each description, the limits (`mcp-limits.ts` and `MAX_RESULT_CHARACTERS`), and the address of the deployment. The first sentence of a description therefore has to make sense to a person.
- **Languages:** the text is in every catalogue. Tool names, descriptions and the names of buttons in other apps stay in English and are marked as English. Only the English page is indexed.
- **While `mcp-server` is off** the page stays and says that apps cannot connect.
- **Privacy note:** it also mentions the access log of our hosting, which has the IP address and time of each request. "Never kept" above is about what the server itself stores. Change the note when either of them changes.
- **`llms.txt`** links to the public pages on the production site, also on Preview. While `mcp-server` is off it says so instead of offering the server; a cached copy can be an hour old.
- **Checked on 26 December 2026** against Preview with Claude Code 2.1.319 and Codex 0.167.0, using only the commands on the page. The steps for Claude, ChatGPT, VS Code and Cursor follow their makers' guides of that day and were not run.

## Test cases

- Each tool: a recorded API response gives a result that matches its output schema and is within 1,500 characters.
- Catalogue: unique names of at most 30 characters, descriptions of at most 500, and each input and output schema converts to JSON Schema.
- Annotations: every read tool is marked read-only in both shapes, and every tool R9 covers is marked untrusted in both.
- Privacy: the fetcher sends no cookie; an unknown API field is absent from the result; a private note reads as not available even to its signed-in owner.
- Errors: 503, a timeout and a malformed response are tool errors; 404 is "not found"; an empty list is a success.
- Adapter: registers with `modelContext`, registers with `toolManager`, does nothing when neither exists, registers all tools or none, and registers nothing on a page loaded while the setting is off.
- Navigation: `open_page` refuses an address, keeps the language, answers only after the page has changed, and with an unsaved note shows the warning and reports that it did not navigate.
- Cancellation: aborting a call aborts its request.
- Voters (phase 2): a malformed identity is 400 or 404, an unknown one is 404, and a gateway outage stays 503.
- Choice of tool (#857): an agent with every tool on offer uses the right one for each of 38 questions, and invents no answer to those that no tool can answer. Started by hand: [how to run it and the last results](../../backend/test/agent-tool-choice/README.md).
- Phase 3: a `POST /mcp` without `Origin` works while every other such `POST` is still 403. A `POST /mcp` with an `Origin` that is not allowed is 403. A session cookie changes nothing. The limit holds when requests are spread over two pods, the site still answers while a client is limited, and no input is in a log or a count.
- Page: it lists exactly the tools `/mcp` offers, states the limits the server applies, shows the address of its own deployment, says so while the server is off, and has no accessibility violations.

## Decisions

Made by the project owner on 24 December 2026.

1. **MCP address:** `api.1694.io/mcp`, in the backend.
2. **Trial registration:** the project owner registers the Chrome trial with their own Google account. One token for `https://1694.io` that matches all subdomains covers production and Preview. Done on 24 December 2026; it is stored as the CI/CD variable `WEBMCP_ORIGIN_TRIAL_TOKEN` (#844). Edge is separate and not planned yet.

## Sources

- [WebMCP draft](https://webmachinelearning.github.io/webmcp/) and [its commits](https://github.com/webmachinelearning/webmcp/commits/main)
- Chrome: [imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api), [best practices](https://developer.chrome.com/docs/ai/webmcp/best-practices), [secure tools](https://developer.chrome.com/docs/ai/webmcp/secure-tools)
- Trial dates: [Chrome trial registration](https://developer.chrome.com/origintrials/#/register_trial/4163014905550602241)
- MCP 2026-07-28: [Streamable HTTP, including the `Origin` rule](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
