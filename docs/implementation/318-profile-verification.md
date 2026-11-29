# Profile verification #318

Started 2026-11-29T15:13:45Z. Source and target: `release/2.0.0`,
`db51ee0b36bbebb4bb4366e6760ab43ffe6dd04f`. **Incomplete acceptance.** Merged at the owner's request with the
live gates below still open.

## Scope and sources

[Work item 318](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/318)
is verification, test maintenance and conditional dead-component removal, not
permission to repair discovered product defects. The one exception, made at
the owner's request on 2026-11-29
([MR note 62244](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/686#note_62244)),
is the 320 px breadcrumb overflow fix in `components/molecules/BreadCrumbs.tsx`.
No other production component, API, transaction builder or publishing contract
changes in this MR.

Consulted the issue body/comments and linked issue metadata, AGENTS.md,
CLAUDE.md, README/CONTRIBUTING, frontend README, CI configuration, current
profile spec 06, stack decisions 07, browser-CI documentation and the Phase 7
implementation records. The referenced `.claude/docs` constitution/spec paths
are absent; current `docs/specs` governs. No nested project agent instructions
or additional plan were found in the isolated checkout. Legacy Yarn/Jest
commands are superseded by pinned Node 26.13.1, pnpm 12.21.0 and Vitest 5.1.1.

The question window received no answers. Retain the ticket target and its
no-product-fixes boundary. No designated wallet, login file or writable
self-hosting endpoint was supplied. Follow-up issue creation was not approved;
a copy-ready draft is delivered with the handoff rather than a live issue.

## Requirements and results

| ID | Acceptance | Evidence and remaining gate |
| --- | --- | --- |
| R1 | Real Preview claim/edit/review/publish through both hosts; submitted, confirmed and published; decline, reload, timeout, no change, login file | Blocked: no authorized test wallet/session/file. Local Edit/Review/hosting and submission fixtures are not real signing. |
| R2 | Downloaded file hash against transaction, GovTool plus another reader, matching/changed/taken-down self-host | Blocked: no real transaction or controlled host. Existing hosting browser test checks downloaded bytes against BLAKE2b-256 locally. |
| R3 | Draft account/DRep/network isolation, account switch, storage failure/download and Save draft with no network | Existing profile draft/store/save tests pass; new owner journey observes no mutation on Save draft. Preview/mainnet real-account acceptance remains blocked. |
| R4 | Real long/non-Latin/absent/malformed/retired/script/automatic profiles, five widths and both themes; large delegator list; all voter kinds | Synthetic profile/Edit/Review/hosting matrices extended to 320/375/768/1024/1280, voter also 1536. Joined journey has a synthetic 1,001-record count. This does not prove the real-data matrix. Hosting passes at 320 after the breadcrumb fix. |
| R5 | Participation/current-delegation reconciliation and server-side bypass limits | Policy GET succeeds live, not enforcement proof. Authenticated bypass checks and hand reconciliation not run. #308 records unavailable delegation dates/epoch ordering and unresolved amount semantics. |
| R6 | Ordered keyboard operation, live announcements, sensible focus; VoiceOver and NVDA | Partial: automated axe, menu/paging/return-focus and native Chromium Enter/Escape checks. No VoiceOver/NVDA. No full-screen-reader or full keyboard-order claim. |
| R7 | 200%/400% zoom, text-only enlargement, reduced motion | Not run. Narrow viewport checks are not browser zoom or text enlargement. |
| R8 | Current unit/Cypress coverage and both joined journeys | Frontend 1,974 tests pass. Visitor and owner journeys pass. Hosting suite passes after the breadcrumb fix; no assertion was relaxed. |
| R9 | Remove replaced components only once unimported, after graph audit | Current route imports require the rebuilt components with those names. Keep them. Step3 and DrepProfileBar already absent. See audit below. |
| R10 | 19 November epoch-boundary, no-change, participation/duration, treasury and voter figures | Blocked: no two-epoch controlled record or independently reconciled withdrawal set. Fixtures are explicitly synthetic. |
| R11 | 21 November boundaries, old drafts, picture notice/upload, automatic options and authenticated check recovery | Partial: local hosting/edit/store tests; anonymous live check with allowed Origin returns 401. Authenticated Preview, both real picture publishes and all numeric boundaries are unverified. |
| R12 | Anonymous JS-independent identity, status/canonical/tab metadata, exact revision/environment | Local direct-GET suite passes, including unknown 404 and upstream 503. Live known/automatic 200 and unknown 404/noindex recorded. Retired identity and live outage not established. Deployment revision caveat below. |
| R13 | Report defects separately, list what was/was not run | 320 px overflow fixed at the owner's request (breadcrumb trail wraps). No release acceptance claim. |

## Slices and locked contract

1. Preserve public and owner contracts. Add the missing connected visitor path
   and owner path to each hosting choice; stop before signing.
2. Update stale test assumptions and local runner configuration. Render rich
   messages with the rich translation API, use real theme preferences, and
   select visible cards rather than the hidden desktop table on phones.
3. Expand existing matrices rather than duplicate them. Record live HTTP
   evidence separately from local synthetic figures; retain product failures.

No shared schema change was needed. Tests-first evidence: unmodified frontend
baseline had 30 failures in `profileMessages.test.ts`, because `profileOwner.notice`
now contains a rich `<date>` tag. After using `t.rich` with its date renderer,
all 49 localization checks and the complete 1,974-test frontend suite pass.
No catalog or application code was changed to make this pass.

## Component audit

GitNexus 1.6.12 indexed this exact checkout (15,230 nodes, 40,829 edges).
Remote MCP's older index did not describe current component bodies, so it was
not used as evidence of dead code. Local `context` was queried for every named
component, supplemented by actual imports because JSX callers were not all
represented by graph incoming edges. No absent graph edge was called proof
of non-use.

| Component | Actual importer / decision |
| --- | --- |
| DynamicDRepProfileCard | `components/profiles/ProfilePageClient.tsx`; rebuilt owner/public wrapper, retained |
| UpdateProfile | `app/[locale]/dreps/workflow/profile/update/step1/page.tsx`; unified Edit, retained |
| UpdateProfileStep2 | `update/step2/page.tsx`; ownership-proof compatibility path, retained |
| UpdateProfileStep3 | Not present; legacy route redirects to Edit |
| UpdateProfileStep4 | `update/step4/page.tsx`; current Review, retained |
| NewProfile | `workflow/profile/new/page.tsx`; current claim details dependency, retained |
| SetupProgressBar | `workflow/profile/layout.tsx`; current two-step progress, retained |
| DrepProfileBar | Not present |

Test-only function impacts are low (one direct test caller for `owner` and the
Edit fixture `setup`, no application processes). Module-level runner environment
has unresolved static callers; its usages were read directly. `detect-changes`
was run before commits. No production symbol was modified before the breadcrumb fix.

## 320 px hosting overflow (fixed)

Run the isolated owner runner with the pinned toolchain:

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm test:profile-hosting-browser
```

At 320 px, light and dark, choose self-hosting, prepare/download the file,
exercise mismatched/unreachable/disallowed/matched responses, then change the
URL. Before the fix the page measured **342 px** wide and the no-overflow
assertion failed. `profileHosting.cy.ts` is an active spec of the gating
`ui-chrome-tests` job (`allow_failure: false`), so this failed that job.

The cause was not the hosting form. Listing every element whose right edge
passed 320 px found only the breadcrumb trail (CIP 1694 › DReps › DRep ›
Update › Hosting): a single-row `inline-flex` list, 326 px wide, ending at
342 px. `BreadCrumbs.tsx` now uses a wrapping flex row with gaps, so long trails
continue on a second line. Gaps also replace `space-x` and its RTL reverse, so
right-to-left spacing needs no special case. The assertion is unchanged.

The isolated owner runner now supplies a non-routable fixture IPFS gateway so
uploads stubbed at the API can reach the hosting handoff. A reused build must
have been built with the same API/network/gateway settings. `cypress.profile.config.ts`
uses a separate support file that allows only local HTTP fixture voter and
participation reads, plus an explicit empty Votes fixture. Unstubbed API reads
still fail. These allowlists are necessary for the SSR fixture API, not a
relaxation of the normal CI support boundary.

The joined visitor journey (`cypress/e2e/Profiles/profile.cy.ts`) stubs every
client read itself, including metadata and votes, so it passes under both the
isolated profile runner and the CI browser runner, whose fixture API serves only
bare voter records.

## Local verification

Node 26.13.1 / pnpm 12.21.0. All results use the source SHA above plus this
branch's test/config/documentation changes. Application sources are unchanged apart from the breadcrumb fix.

- `pnpm test --maxWorkers=6`: 213 files, 1,974 passed.
- `pnpm typecheck`: application and Cypress pass.
- `pnpm lint`: zero errors, 118 pre-existing warnings; touched test files have no new warnings.
- Production `pnpm build`: passes, with fixture API/network/IPFS gateway.
- Edit/Advanced/Review/owner browser suite: 40 passed.
- Voter browser suite: 16 passed, including actual preference-selected themes.
- Joined visitor: 4 passed, 375/1280 light/dark, paging/count focus, voter and
  browser Back plus directory query/focus restoration.
- Public frame/profile/ownership: 29 passed; profile matrix includes all five widths.
- Locale fixture suite: 24 passed in the prior complete run; no locale spec changed.
- Native Chromium: Enter opens treasury explanation; Escape returns focus;
  keyboard focus exposes figure definition. This is not a screen reader test.
- Hosting: 11 passed, 2 failed (320 px light/dark) before the breadcrumb fix;
  13 passed after it.
- CI browser runner (`ci/run-browser-tests.mjs`, archive fixture API, default
  support file, Electron): joined visitor 4 passed, Edit/owner 40 passed, voter
  16 passed; hosting 11 passed, 2 failed (320 px light/dark) before the
  breadcrumb fix.
- Direct GET suite: status/title/canonical/robots, JS-independent identity,
  automatic-option redirects and anonymous server reads pass locally.

Cypress runners were limited to four concurrent processes; the final unit run
used six workers alongside two browser processes (eight total). Native keyboard
checks are serial by design. Backend/queue and their integration suites were not
rerun: this MR changes frontend tests/harness/docs and one breadcrumb class list, no
API or queue code.
Remote CI was not checked during verification. The breadcrumb fix's MR
pipeline result is recorded on the MR.
No test was disabled and quarantine was unchanged.

## Live evidence and revision boundary

[Recorded HTTP results](evidence/318-preview-checks.json) include UTC times,
response content hashes, status, raw-HTML title/canonical/robots and profile-frame
presence. A known fixture ID from the local harness is not a known Preview DRep:
its 404 is not a defect. Live identity checks instead selected DRep John from
the actual Preview directory response.

At inspection, GitLab environment 16's last recorded successful deployment was
15105, `581016d96ff23d58fb87feb01d9a4eb5b7144942`, release/2.0.0,
2026-11-29T10:32:50.610Z. This is deployment-API provenance, not an independent
runtime build attestation; it predates the local `db51ee0b` source. The environment's
stored external URL is malformed; the known project URL `preview.1694.io` was
used. No environment setting was changed.

Known DRep John and Always Abstain return 200 with identity in raw HTML;
unknown ID returns 404/noindex. Canonicals point to `www.1694.io` as currently
configured; environment-specific canonical policy was observed, not changed.
The anonymous metadata check with the allowed Preview Origin returns 401.
The limits policy endpoint returns 200 and the documented numeric limits; this
is not an authenticated bypass/enforcement test. No retired record was selected
from the filtered live response, and no outage was induced on a shared service.

## Release gates

At the owner's request this MR was merged and #318 moved to In Review with
live Preview, screen-reader, zoom and native-speaker acceptance still open. A
green unit or browser suite cannot substitute for those checks.

A human may run `app-preview` with `DEPLOY_WEBSITE=true` after deciding which
release revision should be tested. `production` is manual only on `main` with
that flag and is not needed for this MR. No deployment, remote mutation,
mainnet transaction or real IPFS publish was performed.

Time: the implementation run added no time entry. The later MR review logged
30m on #318. The 320 px breadcrumb fix answers a review comment, so it is a fix
and adds no time.

## Final diff review

OCR 1.13.13 delegation selected 13 reviewable files and one excluded test file.
All 14 changed files were reviewed, including the excluded file; none skipped.
Repository rules and the full target-to-feature diff were inspected inline.
No remaining findings in the test/harness changes. The unperformed acceptance
checks remain release gates,
not a claim of a clean release. No application instrumentation changed.
