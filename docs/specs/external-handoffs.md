# External handoffs (#324)

Contract: `externalUrl(kind, id, { network, explorer })` builds all explorer,
GovTool, AdaStat and internal action URLs. `governanceActionLinks(id, options)`
returns ordered `Handoff` records, with `single`, `currentActionId`, the independent
`view` preference and the configuration's internal-page availability switch.
`useExternalLinks` reads the site network and the existing preference store.
`ExternalLink` uses the shared UI Link, supplies destination-aware accessible text
and opens external destinations without a confirmation.

Requirements:

- R1: all three explorer kinds × three explorers × two networks; encoded IDs,
  default Cardanoscan and configurable unsupported-kind fallback.
- R2: all GovTool-only handoffs, distinct AdaStat actions, network-safe hosts and
  action identifiers; no hand-built component destinations.
- R3: shared ExternalLink, ↗, new tab, noopener noreferrer, destination-aware name.
- R4: live preference changes, default and configured network, preference separation.
- R5: governance ordered/single/self-page rules; one availability switch off until
  #424; saved selection survives toggling it. Internal links stay in the same tab.
- R6: migrate existing callers, including #283, #309 and transaction results;
  enforce central ownership with a source guard.
- R7: browser-check the eighteen explorer routes and AdaStat action encoding;
  report blocks honestly, not as successful destination verification.

Sources: issue #324 and its 52 system notes; directly linked issues #241, #252,
#323, #283, #309, #316, #245, #327, #329, #336, #337, #361, #378, #381, #383,
#419, #424, and #420; current specs 04 §15.5, 07 §8 and 14; root AGENTS,
CLAUDE, CONTRIBUTING, frontend README, release-stack spec 07, CI, UI Link and
preference store. Referenced `.claude` constitution/spec paths are absent; current
tracked specs are authoritative. No adjacent project instructions were found.

Decisions: target release/2.0.0. This ticket does not build governance pages or
Preferences controls. Keep the internal-page switch off. Vitest supersedes the
older ticket's Jest wording. Keep existing legacy screen layout except the links;
new components use the token-based shared primitives. GitNexus's shared index
finds governance callers but misses newer functions and reports unknown risk;
manual source/caller inspection supplements it.


## Verification and release gates

Node 26.13.1, pnpm 12.21.0. Full Vitest suite: 196 files, 1758 tests pass,
four workers to avoid competing with other sessions on the host. Format,
application/Cypress typecheck and lint pass (131 existing warnings).
Preview production build succeeds. Native Chromium tests on the production
voter page at 375 and 1280 px verify real cross-tab preference changes, no
horizontal overflow, keyboard Enter opening a new tab with a null opener and
preserving the original page. Native Cypress Voters/overview and Home/panels:
26/26 pass, retries zero, browser Chromium 158, no wallet or chain submission.
The retained voter browser test verifies storage-event updates of existing links.

The browser route audit used real identifiers from AdaStat's lists on each
network on 29 November 2026. Each of the eighteen combinations was opened in
Chromium, not just fetched. A 200 shell alone was not counted as data verification;
AdaStat's mainnet account page was rechecked after a longer data wait.

| Network | Explorer | Transaction | Stake address | DRep |
| --- | --- | --- | --- | --- |
| mainnet | cardanoscan | 403 bot-verification wall | 403 bot-verification wall | 403 bot-verification wall |
| mainnet | cexplorer | 403 bot-verification wall | 403 bot-verification wall | 403 bot-verification wall |
| mainnet | adastat | Page and identifier loaded | Page and identifier loaded | Page and identifier loaded |
| preview | cardanoscan | 403 bot-verification wall | 403 bot-verification wall | 403 bot-verification wall |
| preview | cexplorer | Page and identifier loaded | Page and identifier loaded | Page and identifier loaded |
| preview | adastat | Page and identifier loaded | Page and identifier loaded | Page and identifier loaded |

AdaStat governance detail pages loaded on both networks using transaction hash
plus hexadecimal index, matching CIP-129. Mainnet example:
`0d9a034453e6629bec902c7415452bdd65425d1fb33196dbda1d26b28bfa795500`;
Preview example:
`37076de640179b3834730fe0b106a759c6a0b3db4c5eb2f76722f4a73c1f7bd200`.
Index 10 is `0a`, not decimal `10`; retained unit tests cover this and decoded
Bech32 IDs. Internal action paths use CIP-129 IDs when a transaction hash is known.
An anchor hash from legacy `govActionHash` props is never a destination ID.

Remaining gate R7: a human must verify the nine routes behind bot walls before
merge. Network-specific route maps can omit an unsupported kind to fall back to
Cardanoscan on that network; a bot wall is not evidence that a route is unsupported.
The 1694.io governance page stays disabled until #424, not enabled here. New
non-English strings are draft translations for #336's community review.

Remote CI is not checked, retried or watched. Manual deployment jobs:
`app-preview` and `production`, for authorized release operators only. No manual
job is needed to inspect this MR, and no deployment was performed.

The shared GitNexus database became unavailable during this run. Its impact
results for ViewExternalGovAction showed 3 direct callers and 3 affected flows
(high risk); newer symbols had missing/unknown results. Precommit detect_changes
failed on the unavailable database. Manual caller searches and complete diff
review supplement, rather than claim to replace, that missing graph evidence.

Integration with release d1d2922d pulled #312 and the new frontend-only profile
limits guard. That guard correctly failed on three new test files importing
backend source. These tests now use the existing mirrored frontend test fixture;
the backend-equivalence guard remains enabled. No assertion or policy was weakened.


## Delivery state

Draft only. Full active browser acceptance is not green. In the wider inventory,
Accessibility/site had two missing governance-participation fixture failures,
Shell/systemPages had a missing loading selector, Theme/theme had a profile-tab
color mismatch, and WalletConnection/sessionEnded stalled after its first passing
case. The 35-spec inventory was attempted in bounded groups, not completed;
19 unique specs completed, of which 3 had the four failures above. Edit profile
completed separately; all feature-specific Home/panels and Voters/overview cases
pass on the final production build (26/26). No assertions were weakened and no
new quarantine or retries were added. These failures are outside the link diff;
a clean target-branch browser comparison was not performed.

The final native production checks at 375 and 1280 px used real browser storage
events between two tabs, then keyboard Enter to open an intercepted explorer tab
with a null opener. The explorer disclosure beneath voter history now changes
with the link destination instead of incorrectly always saying Cardanoscan.
No browser jobs or monitors remain running. The shared GitNexus change checker
could not complete because its index database was unavailable. Inline review
used OCR v1.13.13 and manual review of all changed files, including exclusions.
