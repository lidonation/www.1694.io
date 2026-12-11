# Voting Center library — #595

## Live Penpot rollout (7 December 2026)

The [optimized shared design library](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=ab3a8046-4d50-817c-8009-01b72e8ab66c&page-id=2e4ad2fd-dd18-5262-9ab1-5451fa204b93) is already the direct library of all four files from specs 20–23. The mains live on `11 Library — Voting Center` there, not in the older 1694.io 2.0 library. No application code changed.

| Part | Native mains | Live linked instances |
| --- | ---: | ---: |
| Note lock banner | 8 | 8 |
| Match cell | 32 | 464 |
| Sentiment panel | 90 | 295 |
| Signal card | 223 | 2,197 |
| Fee and donation block | 72 | 230 |
| **Total** | **425** | **3,194** |

| Consumer | Revision before → after follow-up | Newly linked instances | Boards changed in follow-up | Existing board checks |
| --- | --- | --- | ---: | --- |
| 33 Voting Center | 74 → 75 | 193 sentiment, 124 fee/donation | 285 | 10/10 over 582 boards |
| 34 Voting Center: delegators | 28 → 29 | 1,628 signal, 106 fee/donation | 360 | 13/13 over 430 boards |
| 35 Voting Center: records and matching | 27 → 28 | 72 signal | 8 | 13/13 over 304 boards |
| 36 Voting Center: moderation, notices, checklist and export | 94 → 95 | 102 sentiment, 497 signal | 194 | 12/12 over 418 boards |

The library moved from revision 42 to 43 for Note lock and Match cell, and from 43 to 44 for the remaining three families. Variants distinguish theme, board width and visual state. The follow-up also separates incompatible layer trees and styles (including partially visible backgrounds behind dialogs), so siblings do not inherit edits from one another. Localized and sample copy use instance overrides when structure and styles match. Of the 385 follow-up mains, 232 have at least two mapped copies; that count is not evidence that an edit propagates.

## Verification and limits

- Representative scratch relinks passed Penpot write validation and read-back for all three follow-up families. Scratch copies were removed.
- Guarded live writes verified the revision and page snapshot before each update and used `skipValidate: false`. Read-back confirmed library component records and matched every mapped root and descendant reference to the plan. Structural checks preserved existing layer geometry, authored paint and text, non-hotspot paint order, and original prototype target references.
- An audit of all 1,734 board records found no remaining top-level layers matching the three follow-up detectors: sentiment heading regions, signal action-card rectangles, and fee controls keyed by the six supported heading strings. This is a scoped structural audit, not a visual search for differently authored lookalikes. The earlier Note lock work covered the banner, not Note key dialogs or locked excerpts; Match cell covered the directory column and its responsive row equivalents.
- Existing DRep, delegator, records/matching and support checks passed **48/48** against live read-back. The native full-file validator, pixel comparison, interactive journeys, and a one-main update propagation test were not run.
