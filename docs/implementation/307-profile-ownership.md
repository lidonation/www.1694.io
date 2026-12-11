# Profile ownership and local draft notice (#307)

## Contract and scope

- Source: work item #307, spec 06 sections 4.2 and 6, spec 04 section 7.
- Branch and target: `release/2.0.0`; implementation branch
  `feat/307-profile-ownership`.
- Reuse `useProfileOwnership` (#280). There is no second ownership query.
- Reuse `useProfileDraft(drepId)` (#310). Account and network belong to the
  authenticated draft scope; no browser-wide update flag is read.
- `OwnershipBand` accepts an optional Edit destination and optional notes
  availability; existing consumers retain their defaults. The public profile
  suppresses Write a note until #242 lands.
- Edit selects the DRep in workflow context and links to step1 through
  `PATHS.editDrepProfileFor`, with only the DRep ID (no draft contents) in the
  query. #311's `ProfileEditAccess` selects that linked DRep on arrival (so a
  new tab or a stale selection still opens the right profile) and then rechecks
  ownership; the query only chooses, it never grants. Claim links to the
  existing claim entry; its redesigned flow belongs to #313.
- Public metadata is exclusively the published record or metadata API query.
  Draft values are never passed to the public renderer.

## Requirements

| ID  | Contract                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Six band states use #280; Checking/Unavailable have no owner action.                                                                          |
| R2  | Claimed owner gets Edit; unclaimed owner gets Claim; no premature Notes.                                                                      |
| R3  | No inline editor/submit modal/old sidebar; public content remains readable.                                                                   |
| R4  | Notice only for a matched owner and this account, DRep and network.                                                                           |
| R5  | Notice names saved date and Continue editing opens selected workflow.                                                                         |
| R6  | Discard confirms, removes only the matching local draft, explains published data is unchanged, and handles failure without losing the notice. |
| R7  | Published metadata never uses a draft, even with stale `isUpdating`; scripted/automatic profiles have no owner controls.                      |

## Guidance and verification provenance

Read: AGENTS.md, CLAUDE.md, CONTRIBUTING.md, frontend README, release stack
rules, UI SDK beta.10 skill/dialog docs, specs 04/06, implementations 304/305/310,
CI definition, ticket and linked work items. `.claude/docs` and `.spec` are absent
from this fresh checkout; the repository's `docs/specs` supplies the current spec.
No external plan was supplied. No adjacent project guidance exists in this fresh
scratch workspace. Started at 2026-11-29T06:12:12Z.

GitNexus resolved the legacy card but no upstream edges; newer frame/band symbols
were missing from its index. Text search verified their callers. Penpot get-file
read timed out; live visual parity is not established by this run.

## Local verification

Node 26.13.1, pnpm 12.21.0; no new dependencies.

- Test-first: owner-control tests failed for the old editor/sidebar and unscoped
  Edit destination; draft-notice tests failed before implementation.
- `pnpm format`: passed. `pnpm lint`: no errors, 158 existing warnings, none in
  the changed production files. `pnpm typecheck`: passed for app and Cypress.
- `pnpm test --maxWorkers=6`: 182 files, 1,653 tests passed. Focused ownership
  runs used one or two workers. A typecheck started during a production build
  saw transient missing generated `.next/types` files; serial rerun passed.
- `CHROME_BIN=<installed Chromium> pnpm test:profile-browser`: build, direct GET
  assertions, 25 Cypress scenarios and native Chrome keyboard acceptance passed.
  New owner scenarios cover 375/1280, both themes, safe confirmation focus,
  Escape/Cancel return, local discard persistence and focus after deletion.
- The shared Modal initially focused its header close button. This confirmation
  hides that redundant control so its first focusable control is Keep draft;
  Escape and Keep remain available. Successful discard returns to the band's
  surviving Edit or Claim link.
- Public record and metadata-query paths use only the published API. #310 already
  removed the browser-wide draft override from global context; no second
  metadata-fetching path is added here.

## Remaining acceptance and boundaries

- #311 (!673) is merged. Its redesigned Edit destination and fresh arrival
  ownership gate are integrated from release/2.0.0 without rewriting the
  existing feature history. No second form or ownership check is introduced;
  the gate only selects the linked DRep before its existing recheck.
- Claim entry already calls the shared ownership hook; the rebuilt proof/create
  journey is #313. Write a note is deliberately absent on the profile until #242.
- All six catalogs contain draft copy. Native-speaker approval remains #317.
- Real Preview wallet/IPFS/native screen-reader acceptance remains #318. No
  Preview or production deployment was done. No pixel-parity claim is made.
- GitNexus change detection ran against its remote checkout and reported no
  changes there; it is not evidence about this scratch checkout. Local diff and
  caller searches were used for coverage. No local graph was available.
- Native issue association is unverified: project auto-close is enabled, so no
  closing relationship is created; use the non-closing MR `Refs #307`.
- Remote CI is not manually triggered or watched. Human release jobs are
  `app-preview` and later `production`; unrelated indexer deploys are not needed.

## Concurrent-run reconciliation

A concurrent implementation of #307 was detected at closeout. MR !674 remains
the sole deliverable; the duplicate local branch was not pushed and is discarded.
Its time is not billed. Existing timelog 1311 is retained, with no additional
entry. The only integration change is the current release branch, including
#311's arrival gate. The shared Edit handoff locale regression found in the
duplicate branch is not part of this MR: this profile already uses localized
links, not that handoff hook.
