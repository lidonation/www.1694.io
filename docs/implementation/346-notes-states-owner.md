# Notes states and owner view (#346)

## Locked contracts

The existing backend `profile-notes.contract.ts` is authoritative: `sharing`
is a repeated query parameter, omitted for all audiences, empty for none.
Only the server's `reader: owner` permits owner totals and sharing counts.
`total` and `sharingCounts` remain unfiltered; `filteredTotal`, cards and cursor
follow the owner's selection. Figures never follow chips. Browser state uses
`sharing`, drops `page` on selection and preserves all unrelated parameters.
Anonymous server rendering never sends a sharing selection or a session.

Owner actions require both the server's owner response and the profile hook's
`owner-claimed` state. Checking/unavailable never render only-you notes or owner
counts. Reusable cards accept actions explicitly; default/global use has none.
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
