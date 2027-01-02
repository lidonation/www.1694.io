# Select several cycles of an off-chain group

On `/cardano-governance-proposals` a reader can select more than one cycle of a group at once, for example MIR withdrawals of 2022 and 2023. This works for every funding group.

## Requirements

- **R1** The Cycle menu is a multiple choice and stays open while the reader toggles cycles. At least one cycle stays selected. With one cycle the button shows its label, with more it shows how many are selected.
- **R2** The address holds the cycles comma-separated in `cycle`, as the filters do. An address with one cycle works as before. Changing the group returns to the default cycle of that group.
- **R3** `GET /actions-proposals` and `/download` merge the rows of the cycles. Search, filters, sort, count and pages apply to the merged list. Each row in the file names its own cycle.
- **R4** Unknown cycles are dropped and named in `corrections.cycle`. With no known cycle left, the default cycle is shown. Repeated cycles count once.
- **R5** A filter that only some of the cycles have leaves out the rows of the others. It is reported as dropped only when no cycle has it.
- **R6** Each card uses the label and state of its own cycle, and names the cycle when several are selected.
- **R7** The summary shows one set of totals when the cycles can be added (see below). Otherwise each cycle has its own set, under its label.
- **R8** Cycle figures, dates, freshness and mandate actions are shown per cycle, under its label. A mandate action that several cycles share is shown once, with all their labels. Each source is listed once, with its latest read. The comparison of both Cardano Builder DAO rounds is shown once.
- **R9** A list of several cycles is not indexed by search engines.
- **R10** If the list of one selected cycle cannot be read, the whole list fails with `503`. A part is never shown as the whole.
- **R11** The synced count is given only when every selected cycle is synced. A list with the cycle that is counted from on-chain records keeps the note on submitted proposals that are not imported.

`/v1/budget-proposals`, `/actions-proposals/freshness` and the agent tools still take one cycle.

## When cycles are added

Decided by Darlington, 1 January 2027: totals where they are safe, otherwise one set per cycle.

- Only closed per-proposal cycles, or payments before governance from the same pot. The treasury and the reserves are never added (#922, R2).
- Never lump-sum groups: both Cardano Builder DAO rounds spend one lump sum.
- Every figure must be known in all cycles, with the same state and source (name and address), read on the same day. A figure that is missing in all of them for the same reason stays missing.
- No group report to compare with, because a report covers one cycle.
- No treasury return that is listed in two of the cycles.

## Test cases

| Requirement | Test |
| --- | --- |
| R2, R4 | `backend/src/actions-proposals/actions-proposals.validation.spec.ts`, `frontend/src/tests/proposalFrame.test.ts` |
| R3, R4, R5, R10 | `backend/src/actions-proposals/cycle-proposals.multi.spec.ts` |
| R7 | `frontend/src/tests/lib/combineCycleSummaries.test.ts` |
| R1, R6, R7, R8 | `frontend/src/tests/multiCycleProposals.test.tsx` |
| R8 | `frontend/src/tests/proposalGroupCard.test.tsx` |
| R9 | `frontend/src/tests/lib/proposalMetadata.test.ts` |
| R11 | `backend/src/actions-proposals/cycle-proposals.multi.spec.ts`, `frontend/src/tests/lib/proposalToolbar.test.ts` |
