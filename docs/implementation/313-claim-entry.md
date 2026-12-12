# Claim entry eligibility (partial #313)

Target: `release/2.0.0`. This is a **Draft, partial implementation**, not the completed claim journey.

## Requirements

| ID  | Contract                                                                                                      | State and evidence                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Keep `/dreps/workflow/profile/new?drep=<id>` as the entry from the profile/account menu                       | Existing address retained; direct route coverage in `frontend/src/tests/ownership/claimEntry.test.tsx`                                                                                                                                                                                                           |
| R2  | Claim, shared proof, then Create profile; no second proof or counted proof step                               | **Blocked**: the current shared claim-proof implementation on `dev` is absent from the target. Do not recreate or bypass it here. The existing `NewProfile` and `UpdateProfileStep2` are retained, not presented as the new journey.                                                                             |
| R3  | Reuse #311's unified editor, titled Create profile with step 1 of 2                                           | **Blocked on R2**: [MR !673](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/673) merged during this run. This branch was rebased onto that editor. The post-claim Create-profile handoff still cannot be completed before the shared proof is available. No copied editor or form was added. |
| R4  | Explicit claimed, mismatch, decline and service-failure results; existing create request; no claim on failure | **Blocked with R2**. No new proof, claim write or result claims were implemented.                                                                                                                                                                                                                                |
| R5  | No automatic/script claim; unregistered target uses Phase 5; already claimed owner opens Edit; others denied  | Eligibility corrections implemented in the claim route. Tests cover automatic options, CIP-129 script headers, server script flags, malformed/missing IDs, retired/404 registration, missing/mismatched/error/refetch records, the claimed-owner redirect and ownership states.                                  |
| R6  | No file upload or draft write before Save draft or Review changes                                             | Entry performs no new upload or persistent write, and waits for the selected target context before mounting the existing form. **Full requirement blocked with R2/R3**: the legacy form/draft behavior is not replaced in this patch.                                                                            |
| R7  | Login-file/hardware signing uses shared signing choices, never a browser-only button                          | **Blocked with R2**. No new signing path was added.                                                                                                                                                                                                                                                              |
| R8  | Accessible, responsive and localized entry                                                                    | Shared token Button and registration modal; all six catalogs contain English fallback strings. Axe, agent control names and route tests pass. Full rendered parity, hardware/login-file journeys and language-community acceptance are **not verified**.                                                         |

## Decisions

- Separate this eligibility correction from the unavailable dependency implementations. Do not copy or rewrite another implementation. The editor arrived through a fresh rebase after its MR merged.
- Keep this MR Draft and #313 unchanged. Do not describe the full claim ticket as complete.
- Parse IDs with the existing `profileLookupId`, not a new credential parser. A CIP-129 script header is disallowed even when the prefix says `drep`.
- Read registration and the shared ownership result before admitting the form. A previously claimed retired DRep may still open Edit; retirement only prevents a new claim. A missing or mismatched record, transport failure or in-flight registration read never admits the form. A background refresh of an already admitted target keeps it mounted; its result still applies. An ownership lookup failure on a retired DRep shows the ownership retry, not the not-registered step. Inactive is not the same as retired.
- Reuse the existing not-registered modal. Continue and Cancel return to the selected public profile; neither creates a claim or edits an unregistered profile. Its existing wallet-oriented wording is unchanged.
- An unclaimed owner's legacy form mounts only after the shared claim context identifies this exact target as owned. This avoids initializing a previous DRep's form or draft during a target transition.
- A claimed owner opens Edit through #307's linked `?drep=` address, so a stale selection never edits another profile.
- Shared `useGetSingleDRepQuery` only gains `isDRepFetching`; existing returned fields and query behavior are unchanged.
- Native issue association must not auto-close #313. Use non-closing `Refs #313`, and report the read-back outcome in the MR.
- No time logged: fix. Only existing claim-entry eligibility defects are corrected; the requested new flow remains blocked.

## Sources

Read #313 and all its comments, linked #240, #276, #280, #307, #311, #317, #318 and the related claim dependency; root AGENTS.md/CLAUDE.md, README/CONTRIBUTING, frontend README, `.gitlab-ci.yml`, stack decisions, profile/ownership specs and existing implementation notes. `.claude/docs/project-constitution.md`, `.claude/docs/specs` and `.spec` are absent from this clean checkout and its bounded parent lookup. No substitute constitution was invented.

The installed UI SDK beta.10 skill/index and interface/testing guidance were read. Existing ownership controls and the registration modal are reused. Modern Web Guidance's accessibility guide informed native headings, named controls and status announcements. Full rendering/parity remains unverified; no claim, result or first-edit board has been implemented in this partial patch.

The four ticket-linked claim/result/first-edit boards were found on the current Penpot Profiles page and their text was read using the authorized get-page API on 29 November 2026. Board provenance and current availability are reported in the MR. No shared design was changed.

## Verification

Run from the repository root:

```sh
pnpm --dir frontend test --maxWorkers=6
pnpm --dir frontend lint
pnpm --dir frontend typecheck
pnpm --dir frontend format
pnpm --dir frontend build
```

Focused test-first run: 13 failures before the eligibility changes. Retained tests extend the existing ownership consumer regression rather than removing it. Six workers; no external wallet, signing or transaction submission in tests. This patch affects frontend only; backend/queue packages are unchanged.

The remote GitNexus connector cannot inspect this isolated clone. A fresh local index (`gitnexus analyze --index-only --name impl313`) and local `detect-changes` are used instead. FTS is unavailable locally; structural graph checks still run. Critical impact is attributed to the shared hook's existing profile/layout consumers, not a changed query contract. Final review and verification receipts are recorded in the MR.

Remote CI is not checked. No manual jobs are triggered. `app-preview` and `production` are manual deployment jobs for the canonical branches; neither is an acceptance task for this incomplete Draft. No deployment is authorized here.
