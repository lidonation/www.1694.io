# Profile update: hosting to signing

Target: `release/2.0.0`. Scope: `/[locale]/dreps/workflow/profile/update/hosting` (`ProfileHostingPage`, `ProfileHostingView`, `ProfileHosting`).

- **R1.** Signing accepts the same owners as Edit. A profile claimed by the signed-in stake (`/dreps/my-claimed-profiles`) may sign even when the wallet holds no DRep key; otherwise the wallet's DRep must pass `verify-ownership`. Edit must never admit an owner that signing then blocks as "Return to Review before signing".
- **R2.** `Continue to signing` opens the shared wallet signing flow (`signAndSubmitTransaction`) directly. There is no intermediate "Open signing options" dialog.
- **R3.** Upload is offered only when there is something to upload. Once the prepared file for a saved draft (same DRep, account, network, `savedAt`, `revision` and published base hash) is hosted, returning to the hosting page restores that file and its address in the tab session, hides `Upload metadata` and enables `Continue to signing`. Any change to the draft or the published base invalidates the restored file.

## Test cases

- R1: wallet without a DRep key, profile listed in the session's claimed profiles, signs; neither claimed nor verified is blocked before any transaction is built.
- R2: `Continue to signing` calls the signing flow once with the hosted anchor; no dialog appears.
- R3: upload, leave and return: no `Upload metadata` button, one upload in total, signing ready; a re-saved draft offers upload again.
