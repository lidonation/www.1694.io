# Ballot rationale drafts

Supersedes the device-local draft text in #582 R1. The checklist marks and the
publication handoff stay as #582 describes.
[Vote readiness](vote-readiness.md) adds the checklist to the same draft route
and requires a rationale before a DRep vote enters the ballot.

## Goal

A voter writes a rationale for each vote straight from the Voting Center queue.
The draft text persists with the ballot like the vote does, so it survives page
loads and follows the voter between devices and browsers.

## Requirements

- R1: `voting_center_ballot` gains `rationale_draft text NULL`, at most 10,000
  UTF-16 code units (the same limit as #582 R3). It is app-owned, off-chain
  data.
- R2: `GET /voting-center/ballot` returns `rationaleDraft: string | null` on
  every entry.
- R3: `PUT /voting-center/ballot/:action/rationale-draft` takes `{ text }` and
  uses the same identity checks as the other ballot routes. Blank text stores
  `NULL`. It updates only a row the voter already has (a choice comes first),
  otherwise `404`. It returns the ballot like the other writes.
- R4: When the stored text changes, the entry's published `rationale` anchor is
  cleared, because it no longer describes the text. Saving the same text keeps
  the anchor.
- R5: Choice writes, removal and draft deletion never change `rationale_draft`.
- R6: Each queue row whose action has a ballot entry shows a labelled rationale
  box. It saves after typing pauses and on blur, shows saving and failed states
  with a retry, and links to the rationale page to review and publish.
- R7: The rationale page reads and writes the same server text. A device-local
  publication whose text differs from the server text is discarded, so the
  page never offers a stale anchor.

## Test cases

- T1 (R1–R5, SQL): saving text returns it; blank stores null; text over 10,000
  is rejected; a row the voter does not have answers 404; changing the text
  clears the anchor, the same text keeps it; choice saves keep the text.
- T2 (R3): the route rejects another credential or role and an invalid body.
- T3 (R6): typing in a queue row's rationale box saves it to the server once
  typing pauses; the saved text is shown again after a reload.
- T4 (R7): the rationale page starts from the server text and saves edits to it.
