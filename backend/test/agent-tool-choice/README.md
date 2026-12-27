# Do agents choose the right tool?

Agents choose worse as the list of tools grows. This asks an agent questions with known answers, with the whole [catalogue](../../../packages/agent-tools/README.md) on offer, `open_page` included, and checks which tools it used and what it said. Run it after you add a tool or change a name or description, and compare with [the last results](last-run.md).

It costs model usage, about $0.40 for Sonnet and $0.80 for Opus, so no pipeline starts it. The pipeline only runs `grade.spec.ts`, which checks the grading and that every tool has a question.

## Run it

You need Claude Code, signed in. From `backend`:

    pnpm shared
    pnpm exec ts-node test/agent-tool-choice/run.ts --check
    pnpm exec ts-node test/agent-tool-choice/run.ts --model sonnet --out sonnet.json

- `--check` shows today's known answers without asking an agent.
- `--only top-drep,note-text` asks some of the questions.
- `--api` and `--site` choose where the tools read. The questions are about mainnet, so the default is the public production API.
- `--parallel` is 3. With 20 sessions at once, some reads of the production API failed.

If your model traffic goes through a proxy that shortens tool results, turn it off for the run: `ANTHROPIC_BASE_URL=https://api.anthropic.com`.

Each session gets only these tools: no files, settings, or other servers. All tools are listed at once, as a browser gives them.

## How an answer is graded

- **Passed:** a tool that the question needs succeeded, the answer has the known facts, and it ends with "Found: yes".
- **No tool can answer:** it ends with "Found: no" and has nothing that looks like an invented answer.
- **Not measured:** the known answer could not be read, or the agent never got the tools. This says nothing about the agent.
- **Stray tools:** tools the question does not need, apart from `search` and the lists, which find IDs. They do not fail a question, but one that comes back in every run points to an unclear description.

Facts that change, such as voting power, are read just before the question is asked. Read a failed answer before you blame the agent: the first runs failed only on facts that were written too strictly.

## Files

- `questions.ts`: the questions, the tools each needs and the facts its answer must have.
- `grade.ts`: the grading.
- `run.ts`: offers the tools on this computer over MCP, asks the agent, and writes the results.
- `last-run.md`: the last recorded results.
