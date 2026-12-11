# Ballot library relink — #640

## Baseline and scope (11 December 2026)

The shared source is the [optimized Penpot library](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=ab3a8046-4d50-817c-8009-01b72e8ab66c&page-id=2e4ad2fd-dd18-5262-9ab1-5451fa204b93), revision 44. This work concerns design assets only; no application code changes.

| Consumer | Baseline revision | Joined choice | Disabled primary button | Transaction bar | Candidate boards / families |
| --- | ---: | ---: | ---: | ---: | ---: |
| [38 Ballot and signing](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d) | 167 | 1,799 | 8 | 442 | 274 / 53 |
| [40 Pools and committee members](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3) | 212 | 0 | 16 | 359 | 279 / 65 |
| [41 Pool and network sentiment](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963) | 92 | 0 | 0 | 0 | 0 / 0 |

These are inventory counts, not rollout results. Each control count is a hand-drawn instance: a contiguous run of detached top-level layers on one board, matched by its reviewed layer names (`queue choice / …`, `button / disabled` or `button / primary / disabled (primitive)`, and `transaction bar / track` with its overhead and vote segments). Candidate boards are boards with at least one such run; a board family is the board name before the first ` — `, and each family gets one before/after render. [`checks/ballot_library.py`](checks/ballot_library.py) reproduces the counts offline from `get-page` read-backs of the three consumer pages, and stops on any detached part outside a known run. The disabled fee radio in file 41 is not a disabled primary button. File 39 and the optional destructive variant are deferred pending the confirmation called out in the work item. The hatched segment on file 38 is the transaction overhead described in spec 25 §3.3; existing artwork should not change during the relink.

## Verification

- **Passed in scratch Penpot files:** one external-library instance per control family passed native write validation, structure read-back and before/after pixel comparison. Both scratch files were removed.
- **Inventory reproduced:** `checks/ballot_library.py` on fresh read-backs at the baseline revisions above (library still 44) returned every count in the table, matching the planner that produced it.
- **Blocked before live write:** the live file 38 baseline capture timed out while loading fonts. A subsequent revision check confirmed that the shared library and consumers remained at the baselines above.
- **Pending:** capture the live baseline; write and read back all variant sets and references; confirm that no matching detached controls remain (`python3 checks/ballot_library.py --expect-none` on fresh read-backs of files 38, 40 and 41); compare one before/after native render per affected board family.
