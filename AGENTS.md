## Frontend UI behaviours (ui-sdk)

For keyboard, focus, selection, dismissal, popups and their ARIA in `frontend/`, use [UI SDK](https://github.com/vercel-labs/ui) (`@ui-sdk/react` and `@ui-sdk/core`, pinned to the same beta version). Before any frontend UI work, read the agent skill that ships with the installed version: `frontend/node_modules/@ui-sdk/core/skills/ui-sdk/SKILL.md` (run `pnpm install` in `frontend` first), then `frontend/node_modules/@ui-sdk/react/docs/llms.txt` for the component index.

- Import from component entries, such as `@ui-sdk/react/switch`, never a package root or `internal/*`.
- Style with the design tokens and `data-slot` / state attributes. Do not import `@ui-sdk/core/web.css`; the 2.0 design supplies the look.
- New UI uses ui-sdk instead of MUI or a hand-rolled `role=` widget. Existing MUI screens move over in their own redesign tickets.
- Tests run in Vitest (`pnpm test`) with the skill's test setup: jsdom, `css: false`, and `src/tests/setup.ts` for jest-dom matchers, `__UI_SDK_STRICT__`, the jsdom stubs and cleanup. Import `test`, `expect` and `vi` from `vitest`; no globals are injected.
- Release 2.0 stack rules are in [`docs/specs/07-release2-stack-decisions.md`](docs/specs/07-release2-stack-decisions.md): no MUI X or new MUI Lab; Tailwind with the design tokens is the only styling system (no Sass); no new Emotion styling (`sx`, `css`, `styled`, `@emotion/*`), enforced by `frontend/eslint.emotion-ban.mjs`. Never add a file to `frontend/eslint.emotion-legacy.mjs`; remove a file when you redesign it.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **www.1694.io** (5974 symbols, 10297 relationships, 187 execution flows). Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> If any GitNexus tool warns the index is stale, run `npx gitnexus analyze` in terminal first.

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `gitnexus_impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `gitnexus_detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `gitnexus_query({query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `gitnexus_context({name: "symbolName"})`.

## Never Do

- NEVER edit a function, class, or method without first running `gitnexus_impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `gitnexus_rename` which understands the call graph.
- NEVER commit changes without running `gitnexus_detect_changes()` to check affected scope.

## Resources

| Resource | Use for |
|----------|---------|
| `gitnexus://repo/www.1694.io/context` | Codebase overview, check index freshness |
| `gitnexus://repo/www.1694.io/clusters` | All functional areas |
| `gitnexus://repo/www.1694.io/processes` | All execution flows |
| `gitnexus://repo/www.1694.io/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
|------|---------------------|
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->