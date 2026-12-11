# Ballot library relink — #640

## Baseline and scope

The shared source is the [optimized Penpot library](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=ab3a8046-4d50-817c-8009-01b72e8ab66c&page-id=2e4ad2fd-dd18-5262-9ab1-5451fa204b93), revision 44. This work concerns design assets only; no application code changes.

| Consumer | Baseline revision | Joined choice | Disabled primary button | Transaction bar | Candidate boards / families |
| --- | ---: | ---: | ---: | ---: | ---: |
| 38 Ballot and signing | 167 | 1,799 | 8 | 442 | 274 / 53 |
| 40 Pools and committee members | 212 | 0 | 16 | 359 | 279 / 65 |
| 41 Pool and network sentiment | 92 | 0 | 0 | 0 | 0 / 0 |

These are inventory counts, not rollout results. The disabled fee radio in file 41 is not a disabled primary button. File 39 and the optional destructive variant are deferred pending the confirmation called out in the work item. The hatched segment on file 38 is the transaction overhead described in spec 25 §3.3; existing artwork should not change during the relink.

## Verification

- **Passed in scratch Penpot files:** one external-library instance per control family passed native write validation, structure read-back and before/after pixel comparison. Both scratch files were removed.
- **Blocked before live write:** the live file 38 baseline capture timed out while loading fonts. A subsequent revision check confirmed that the shared library and consumers remained at the baselines above.
- **Pending:** capture the live baseline; write and read back all variant sets and references; confirm that no matching detached controls remain; compare one before/after native render per affected board family.
