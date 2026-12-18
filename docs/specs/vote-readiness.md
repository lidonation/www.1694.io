# Vote readiness and a required rationale

Extends [ballot rationale drafts](ballot-rationale-drafts.md). Issue #734.

## Goal

A DRep sees on each Voting Center tile whether an action is ready to vote on:
a vote chosen and a rationale written. A DRep vote enters the ballot only once
it has a rationale. How a rationale is written, composed with the checklist,
published and anchored does not change.

## Requirements

- R1: Each DRep queue tile whose status is Not started or Drafting ends with a
  readiness line: the next step (`Choose your vote`, `Write a rationale`,
  `Ready`), an `n of 2` count, a two-part bar, and the labels `Your vote` (with
  the chosen vote) and `Rationale`. The tile's accessible name states each
  step's state in words. Tiles already voted on chain show no line.
- R2: Readiness is read from the ballot on the server, never from the browser.
  An entry has a rationale when it has a published anchor, draft text, or a
  constitution checklist that is included in the rationale with at least one
  marked answer.
- R3: `voting_center_ballot` gains `rationale_checklist jsonb NULL`, at most
  512 KiB. `PUT /voting-center/ballot/:action/rationale-draft` takes
  `{ text, checklist? }`: leaving `checklist` out keeps the stored one, `null`
  clears it. The checklist never changes the published anchor. `GET` returns
  `rationaleChecklist` on every entry.
- R4: A DRep vote moves into the ballot only when its entry has a rationale.
  The server keeps a choice without one outside the ballot rather than refusing
  it. An entry already in the ballot keeps its place when its choice changes.
  Committee and SPO ballots are unchanged.
- R5: Choosing a vote without a rationale saves it outside the ballot. Add to
  ballot stays visible; while disabled it shows the reason beside it, tied to
  the button with `aria-describedby`.
- R6: A rationale written in the browser before the vote existed is copied to
  the ballot entry when the vote creates it, unless the entry already has a
  published anchor. The rationale page reads and saves the checklist with the
  text.

## Test cases

- T1 (R2–R4, SQL): a DRep entry stays out of the ballot with blank text, an
  excluded checklist or one without marks; it enters with text, an included
  marked checklist or an anchor; a legacy entry keeps its place; committee is
  unchanged; the checklist round-trips without dropping the anchor; the largest
  accepted checklist fits; the migration rolls back and reapplies with rows.
- T2 (R3): the route validates the checklist shape and limits.
- T3 (R1, R2): tiles name their readiness from the server copy, not from a
  browser draft, and voted tiles have none.
- T4 (R5, R6): Add to ballot is disabled with the reason until a rationale
  exists; an earlier browser draft joins a new entry, never an existing one.
- T5 (R6): a checklist saved on one device is shown on another.
