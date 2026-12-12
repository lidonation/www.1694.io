# #297 — Your DRep in the directory

Started: 2026-11-28T09:53:05Z. Target: release/2.0.0.

## Requirements and locked contracts

- R1: A signed-in delegator has at most one marked row/card: primary tint,
  leading bar, solid Your DRep badge before status.
- R2: Off-page or filtered-out delegation gets a note with name/short ID and
  a stable public profile link. Never show a note while the list is loading.
- R3: Automatic options match by their own IDs and retain their accent theme.
- R4: Other rows match drep_raw to chainId by the final 56 hexadecimal
  characters, independent of legacy/CIP-129 encoding. When both sides state
  their kind, a key-hash delegation never matches a scripted row (has_script
  against the row type).
- R5: Signed out/no stake key/no delegation means no marker or note; no
  delegation request without a stake key; never retain another account's mark.
- R6: Cache keys isolate stake keys; confirmation invalidates that account's
  current delegation. Existing implementations are retained and regression tested.
- R7: Responsive table/cards, accessible textual signal, both themes, six locales.

No API contract changes. DirectoryDRep gains optional chainId. Matching lives in
one pure helper taking the existing currentDelegation shape and a row identity.
The existing query hooks supply delegation and off-page profile names. Query
keys and the confirmation callback already satisfy R6 on the target branch.

## Sources and decisions

Read #297 and all comments, linked #239/#294/#299/#300 and #283 context;
AGENTS, CLAUDE, README, CONTRIBUTING, frontend README, release stack decisions,
UI discovery spec and #294 implementation notes, shared Table/Badge patterns,
wallet state, current delegation/profile hooks, confirmation flow and CI.
Referenced .claude constitution/spec directory is absent. No applicable nested
AGENTS/CLAUDE, external .spec or local project plan found in bounded discovery.
Generic responsive-table guidance does not override existing ticket breakpoints.
No new widget is needed: semantic text and a native locale-aware profile anchor.
Translations are provisional pending #299 native-speaker review.

Preview wallet checks (including pre-CIP-129 delegation) require a human wallet;
no live chain submission or deployment will be performed by this run.

## Verification and review

Integrated with release target d62676f2 (including #295). Final checks use Node
26.13.1 and pnpm 12.21.0; earlier exploratory Node 24 checks are not release evidence.

- Frontend: 145 files / 1,289 tests pass; format, lint (existing warnings only),
  application/Cypress type checks and production build pass.
- Production directory runner: 54 browser tests pass in Electron, including
  10 new delegation cases, 375/768/1280px in both themes, both automatic options,
  legacy credential matching, off-page profile links and keyboard focus.
- Axe passes on the new badges and off-page note, including rendered contrast.
  A whole-results exploratory scan flags label-content-name-mismatch in the
  unchanged #295 long-name full-ID control, despite its accessible name including
  the displayed shortened ID. That broader scan is not claimed green and remains
  for #300 investigation. No pre-existing tests or axe rules were weakened.
- Public script-stripped English/German HTML, canonical/robots variants and stable
  public anchors pass in the production runner. Personalized markers are client
  state and are not emitted for anonymous server requests.
- Backend: 599 unit tests pass, 11 SQL tests skip without the disposable metrics
  database URL. Queue: 114 unit tests pass. Both packages pass format, lint,
  typecheck and build; neither package's source is changed.
- Full app E2E attempts fail on missing web_db / local Redis; backend also has an
  empty drep-claim suite and 12 activity checks skip without their database URL.
  These are validation blockers, not passing integration evidence.
- Adversarial review used OCR 1.13.13 rules and the complete target diff. Removed
  new nested ternaries per project rules. No outstanding findings in the changed
  code. The remote GitNexus index cannot inspect this isolated checkout; manual
  caller/diff checks replace that unavailable analysis, not a false clean result.

The initial failing tests were observed before implementation. Existing
stake-key isolation and confirmation invalidation are unchanged and covered by
queryCompatibility, delegationIdentity and delegation/entryPoint tests. New
regressions prove the marker moves on refreshed data without remounting.

Penpot get-file timed out, so direct board parity is unverified. Screenshots were
rendered and the mobile dark view inspected against the written rules. Native
screen-reader and pre-CIP-129 real-wallet Preview checks are not claimed done.

## Delivery gates

The 28 November review marked the MR Ready and #297 In Review once local checks
passed. Full-app integration and manual Preview wallet acceptance remain human
gates before release. No merge,
deployment, remote CI trigger/watch, chain submission or infrastructure change.
Remote CI: not checked. Manual deploy jobs app-preview / production remain human
release operations; this feature adds no environment variable, migration or job.
Native issue association is verified on delivery using GitLab's related-MR and
closes-issues readbacks; only a non-closing Refs reference is written.
