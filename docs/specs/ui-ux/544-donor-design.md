# Donor line and naming prototype (#544)

| Field | Value |
| --- | --- |
| Ticket | [#544](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/544) |
| Status | Partial implementation; manual viewer walk and native validation outstanding |
| Code baseline | `release/2.0.0` at `c0bb8130` |
| Design source | Main revision 3360; canonical shared library revision 39 |

[Read-back evidence](assets/donor-design-544.json) | [Original design and decisions](11-analytics.md)

This change is Penpot-only. The main file `567e025f-9099-812e-8008-f346ae1e37b3` advanced from revision 3356 to 3360. The canonical shared library `ab3a8046-4d50-817c-8009-01b72e8ab66c` advanced from 38 to 39. The `release/2.0.0` base is `c0bb8130`.

| Requirement | Result |
| --- | --- |
| R1. Donor line in the library and on page 29 | Ten named states, each light and dark, on `11 Library` and the canonical library. 199 page-29 instances, including all 60 reference-sheet lines. Five table lines remain detached: three unnamed multi-address lines and two signed-in desktop lines whose status is text rather than a Badge. Their source shapes are unchanged. |
| R2. Matching Headers | Three 1280 px Treasury Headers linked to the saved #488 Analytics variants. The other 27 remain unchanged: the compact layout, signed-in or no-current-item structure does not match those mains. |
| R3. Main prototype | 15 existing 1280 px light boards copied to `12 Prototype`; the existing Analytics/Treasury Donations card has one added transparent click target. 41 new links resolve, and all 11 steps from the row to naming and back to unnamed resolve. The route and board IDs are in the evidence. |
| R4. Manual viewer walk | Not completed. A 1280 px authenticated Chromium attempt did not reach a rendered board; graph verification is not a click-through. |
| R5. Penpot native validator | Blocked: the main editor did not reach readiness. Writes used server validation enabled; that is not a full native validation result. |

## Checks and boundaries

- Both component indexes gained exactly 20 records and kept every existing record. Existing page-11 objects, style tables and unrelated page pointers were unchanged. Page 29 retained all 103 root boards in order and all existing painted attributes. Its 17,898 style references resolve. Every persisted donor-instance shape reference was checked against its corresponding main, and parent-child links were checked in both libraries and page 29.
- Read-back found hidden placeholders added before their instance frames. Two scoped corrections repaired only the 139 new hidden placeholders and restored the exact original root board list. The planner and regression test now require the parent-first add order.
- Shared-library consumer membership stayed at 69. Of the 68 consumers besides the edited main file, 61 readable revisions were unchanged and six legacy files were inaccessible. The optimized review file moved from 30 to 37 during the check. It was not written by this task; the cause of the revision change was not verified. Nothing was force-synchronized.
- Launch the [main prototype from Home](https://penpot.2lovelaces.io/#/view?file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=6777a122-d2ec-582c-86e2-35ba65969e18&frame-id=c5dfa9f2-54bd-52f5-858f-1ff70a1d5c66). Click Analytics, then the Donations card and “Is this yours?”. Follow the recorded steps through “Remove name” and “Done”. Confirm the donation shows no name again. No wallet action is real in this prototype.
- `donor_prototype.py` and `donor_library.py` are offline planners, not live write entry points. Do not replay a saved plan against a newer file revision. The tests cover add-only navigation, an unexpected destination, the Home entry, add order and ambiguous variants.
