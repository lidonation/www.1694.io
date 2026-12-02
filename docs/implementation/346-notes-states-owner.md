# Notes states and owner view (#346)

## Locked contracts

The existing backend `profile-notes.contract.ts` is authoritative: `sharing`
is a repeated query parameter, omitted for all audiences, empty for none.
Only the server's `reader: owner` permits owner totals and sharing counts.
`total` and `sharingCounts` remain unfiltered; `filteredTotal`, cards and cursor
follow the owner's selection. Figures never follow chips. Browser state uses
`sharing`, drops `page` on selection and preserves all unrelated parameters.
Anonymous server rendering never sends a sharing selection or a session.

On the tab, owner actions require both the server's owner response and the profile
hook's `owner-claimed` state. On a readable note's detail page, the existing server-
verified ownership hook gates the same opt-in actions. Checking/unavailable never render only-you notes or owner
counts. Reusable cards accept actions explicitly; default/global use has none.
A settled ownership answer for a DRep/voter pair is reused by every observer
(`staleTime: Infinity`); each owner card and rationale chooser mounts one, and a
refetch on mount would flip the state to checking and remount the list.
`retry()` still re-checks and a wallet switch uses a new query key.
Route catalogs are added with `ScopedMessagesProvider`, never by resending the
layout's app catalog.
Delete belongs to #352 as explicitly specified by #346. Existing #335 supplies
the functional vote chooser; existing workflow route supplies editing.

## Requirements

- R1 Loading skeletons, neutral visitor empty panel and retryable isolated error; no side column in those states.
- R2 Delegation failure sentence and retry above the list; restricted notes withheld.
- R3 Three-line title/excerpt, full accessible title, locale numbers and bounded 300px figures/tags.
- R4 Confirmed owner's band above tabs, Write a note beside count and owner-empty explanation.
- R5 Server-backed Show chips/counts, all on by default, URL/reload/Back restoration, unfiltered owner figures.
- R6 Opt-in card edit and functional rationale actions, only-you explanation, no controls during ownership checking/unavailability or on another profile/global cards.
- R7 Message catalogs, UI SDK/tokens, keyboard and accessibility tests, no Coming soon.

## Sources and decisions

Current #346 body and every system comment; linked #345 merged as !755;
current release/2.0.0, AGENTS.md, CLAUDE.md, frontend README, docs/specs/ui-ux/08,
spec 04 ownership, stack decisions and #345 implementation contract. Referenced
`.claude/docs` constitution/spec directory is absent; the tracked current specs
are used instead. Target is release/2.0.0. No migration or infrastructure change.

## Verification and review

- Production build, anonymous raw HTML and 67 Cypress checks passed using the
  local Preview-shaped fixture API. Native Chrome Enter/Escape and focus-return
  checks passed. The focused 16-check profile frame rerun also compares overflow
  against the document's actual client width at 320, 375, 768, 1280 and 1536 px.
- `pnpm test --maxWorkers=3`: 283 files, 2,747 tests passed on the committed head. Six workers caused an unrelated
  Mesh-import timeout under concurrent browser work; three workers retained every
  test and its original deadline. No retries/skips or timeout changes were added.
- `pnpm lint`, `pnpm typecheck`, `pnpm format`: passed. Lint retains 85 existing
  warnings outside changed files, not a clean-warning claim.
- The real #335 chooser is exercised through the shared owner panel, including
  its empty-vote state, dismissal and focus return. Global/default cards remain
  passive even for an owner. The paging regression test prevents Only you cards
  returning while the independent ownership hook is unavailable.
- Penpot file revision 3089: inspected all six #346 board trees and their text,
  dimensions and layout references with the authorized API. Owner-empty copy
  matches the live board. Local 1280 and mobile renders were inspected for
  hierarchy, wrapping and clipping. Pixel-perfect design parity and live wallet
  verification are not claimed. Live network/wallet acceptance remains #355;
  Delete UI remains the explicit #352 boundary; 1536 two-column redesign is #353.
- A fresh local GitNexus index supplies LOW targeted production-symbol impacts.
  The aggregate map reports CRITICAL across 637 flows because the local test
  fixture callback `api` is name-resolved across unrelated API call paths. Manual
  diff review confirms no backend/remote API or infrastructure edits. The additive
  `PATHS.editNote` route leaves all existing path properties unchanged.
- Final review uses OCR delegation rules only, never another model. Initial review
  found a pagination path that could restore owner cards while the independent
  ownership state was unavailable; the retained red-first regression now passes.

## Operations and boundaries

No migrations, environment variables, secrets, manual job runs, deployments or
remote CI monitoring. Existing manual `app-preview` remains human-controlled with
`DEPLOY_WEBSITE`; production is only on `main` with deployments enabled. English
strings live in `messages/profile-notes.en.json`; other languages remain #354.
GitLab work item 4002 exposes no STATUS widget in its current widget inventory.
Its status labels are not changed through an unrelated label mutation.
