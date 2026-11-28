# Directory ID controls (#295)

Target: `release/2.0.0`. Depends on the responsive list in #294.

## Locked contracts

- `DirectoryDRepId({ id: string, name?: string | null })`, default export from
  `components/molecules/DirectoryDRepId.tsx`, is shared by table and card identities.
- The automatic options never render this component (#294's responsibility).
- `handleCopyText(text, onSuccess?, onFailure?)` retains the existing success
  callback payload (`Copied!`); the optional failure callback receives the error.
  Missing clipboard support, synchronous throws and rejected writes all use it.
- `shortenDRepId` from #294 is the 13…5 abbreviation; legacy `convertString` stays unchanged.

## Requirements and slices

| ID | Contract |
| --- | --- |
| R1 | Copy the whole ID, replace the row copy control with Copied for 2 seconds, announce once locally, never toast. |
| R2 | Distinct accessible copy names include the DRep name or shortened ID. |
| R3 | Failed clipboard write opens the same selectable full-ID panel; existing helper callers keep success behavior. |
| R4 | Pressing the shortened ID opens a named non-modal panel, with CIP-129 heading, whole mono ID and a copy control. |
| R5 | Escape/outside press dismisses the panel and returns focus to its ID; normal Tab navigation is not trapped. |
| R6 | The panel fits 375px, wraps the ID and permits selection; automatic options have no ID controls. |

Slices: clipboard contract/tests; ID feedback and panel/tests; #294 integration and browser verification.

## Decisions and sources

Read issue #295 and its notes, dependency #294 and source #239 (including notes),
related #299/#300/#305/#384/#417, AGENTS.md, CLAUDE.md, frontend README, specs
03/05/07 and the installed UI SDK popover/testing guidance. The .claude/docs
constitution/spec path named in CLAUDE.md does not exist; docs/specs is current.
Use the pinned UI SDK for dismissal, positioning and keyboard semantics, project
role tokens and Badge/Icon components. No MUI, Emotion or new dependency.
Open on press only, as #295 explicitly permits, avoiding focus-triggered surprises.
Human translation/community approval remains #299. Penpot API inspection initially
timed out; no design-source edits are part of this work.
