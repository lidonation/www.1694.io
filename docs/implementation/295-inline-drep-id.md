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

| ID  | Contract                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------- |
| R1  | Copy the whole ID, replace the row copy control with Copied for 2 seconds, announce once locally, never toast.   |
| R2  | Distinct accessible copy names include the DRep name or shortened ID.                                            |
| R3  | Failed clipboard write opens the same selectable full-ID panel; existing helper callers keep success behavior.   |
| R4  | Pressing the shortened ID opens a named non-modal panel, with CIP-129 heading, whole mono ID and a copy control. |
| R5  | Escape/outside press dismisses the panel and returns focus to its ID; normal Tab navigation is not trapped.      |
| R6  | The panel fits 375px, wraps the ID and permits selection; automatic options have no ID controls.                 |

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

The success badge replaces the icon/text visually inside a stable, disabled,
focusable UI SDK button, avoiding a lost keyboard focus target during the two
seconds. One permanently mounted polite live region announces success per row;
the panel and row share that state. The panel's copy name adds its context to
avoid duplicating the row copy name while open. All six locale catalogs include
initial translations; native-speaker approval remains #299.

GitNexus reports LOW risk for handleCopyText (4 direct callers, 5 total, no
indexed processes). DirectoryDRepId is new and absent from its index. Its
remote graph server cannot read this sandbox worktree, so detect_changes rejects
the path; manual diff/caller review substitutes, not a claimed graph pass.

Review corrections: include the shortened ID after a supplied name so equal
DRep names do not produce equal control names. Outside dismissal restores focus
in the next task after the SDK's completion callback, avoiding native pointer
focus defaults that run after the microtask checkpoint. It restores focus only
when focus was lost to the page body or a non-tabbable container such as
`<main tabIndex={-1}>`: a press on another control or open panel (a different
ID, the search field, a link) keeps focus there. Pending focus work is
cancelled on unmount. Keyboard focus-out must not restore it, so Tab remains
free to leave. Native Chromium Enter and Space were exercised
separately from Cypress: Enter simulation did not activate the trigger in this
runner. The retained Cypress test opens by pointer and exercises native Tab
exit; separate Chromium execution proved native Enter and Space activation.

Before delivery, release advanced from `1cf900ad` to `b759cef9` with #286's
wallet translations and tests. The new target was merged rather than rewriting
#294's already-pushed `74a8aaf70` prerequisite ancestry. Both changelog additions
were retained, and all directory keys and controls remain unchanged. Final local
verification is re-run on this integrated tree. No remote CI is monitored.
