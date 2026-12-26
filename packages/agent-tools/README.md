# agent-tools

The one catalogue of tools that 1694.io offers to AI agents. A tool is defined here once, and each adapter serves it as it is: the browser first, a network server later. The rules come from [the spec](../../docs/specs/agent-tools-webmcp-mcp.md).

Nothing here knows about React, NestJS or an agent protocol. The package imports only `zod`, from the app that uses it.

## Files

- `catalogue.ts`: the list of tools, and their schemas as JSON Schema.
- `tool.ts`: what a tool is (`defineTool`) and how a call runs (`runTool`).
- `public-fetcher.ts`: the anonymous `GET` client. A tool has no other way to read.
- `fields.ts`: shared fields: page address, ada amounts, DRep names, cut text.
- `tool-error.ts`: the ways a read can fail.
- `catalogue-rules.ts`: the checks the tests run on every tool. Adapters do not load it.

## Add a tool

1. Define it with `defineTool` and add it to `catalogue`. Its input refuses fields it does not declare.
2. In `read`, name only the response fields you need. Read public routes only, never one on the spec's "Never exposed" list. The fetcher cannot tell the difference. For a DRep's name, spread `drepNameSource` into the response schema, so an unverified name is never reported as verified.
3. In `project`, build the result. Include `url` from `pageUrl()`. Shorten long text with `cutText()`.
4. Set `untrustedContent: true` when the result can hold text written by people outside the team.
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

## How the apps get it

The frontend imports these files directly. `/packages` has no `node_modules`, so `frontend/tsconfig.json` and `frontend/vitest.config.mts` point `zod` at the frontend's copy. A new file needs a `COPY` line in `frontend/Dockerfile` and a mount in `docker-compose.yaml`; `sharedBackendContract.test.ts` fails without them.

The backend does not use the package yet. When it does, add it to `scripts/sync-shared-packages.mjs`.
