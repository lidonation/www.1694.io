# Global Notes release readiness (#410)

Target: `release/2.0.0`. Started 2026-12-02T12:08:21Z; inspected baseline
`10a6e1a5`. This is a bounded validation handoff, not permission to activate.

## Locked requirements

| ID  | Release requirement                                                                                                                           | Planned evidence                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| R1  | Reuse the #259 footer, one localized Explore link after CIP-1694 and before MBOs, no header/mobile entry, fail closed                         | Existing Footer/footerContract tests plus release-record guard                                  |
| R2  | Four reader roles, multiple authors and three audiences; navigation/Back/page restoration, paging recovery and cache invalidation             | PostgreSQL note-access tests; implemented browser matrix after #409 lands                       |
| R3  | 375/768/1280/1536, both themes, long content and all six locales against exact boards; final loading/header/date and page-17 overlap evidence | Existing global browser suite plus locale/reflow checks; design comparison separately           |
| R4  | One h1, ordered headings, keyboard/focus, announcements, contrast, intended 44px targets, reduced motion and zoom/reflow                      | Browser semantic/axe checks; native keyboard checks; human screen-reader/zoom review separately |
| R5  | Named reviewer, date and corrections for en/de/ja/sw/vi/zh; prototype result and accepted exceptions confirmed by Darlington                  | Explicit pending review register; never infer approval from merge                               |
| R6  | Built-version anonymous extraction/privacy, localized metadata, stable public pagination and working advertised destinations                  | Production-mode fixture harness; #409-dependent pagination remains blocked                      |
| R7  | Update spec 08 and revision/environment/evidence record with pass/fail/blocked results                                                        | Adjacent structured release evidence and this record                                            |

## Decisions and boundaries

- Keep `NOTES_FOOTER_ENABLED = false`. #409 is open and absent from the target:
  the request hard-codes page 1 and there is no load-more control. Do not copy its
  implementation into a release-validation ticket or turn first-page checks into
  full lifecycle acceptance.
- Build checks use fixture APIs, not real chain/wallet/deployed infrastructure.
  Backend HTTP/PostgreSQL permission checks are independent of browser fixtures.
- Human language review, native screen-reader output and accepted design exceptions
  cannot be fabricated. No exception has been accepted in this run.
- Historical design revision 1856 and its exact inventory remain historical.
  Page-17 canvas overlaps are design-evidence concerns, not runtime CSS defects.
- No merge, deployment, remote CI trigger/watch, design-source mutation or footer
  activation is authorized by this handoff.

## Sources and discovery

Read #410 and its notes/links, #409/#259/#392/#411 and their notes, merged !588
(description, discussions, diff and historical pipelines), root AGENTS/CLAUDE,
README/CONTRIBUTING, frontend README, release stack decisions, spec 08 section 3.1,
its 392 inventory, footer documentation and #407/#408 implementation records.
The project-specific `.claude/docs/project-constitution.md`, `.claude/docs/specs`
and `.spec` referenced by CLAUDE are absent, including bounded parent/adjacent
checkout discovery. Current tracked specs supply the contract. The shared
GitNexus index predates this implementation; local indexing is used where possible.

## Results

Local bounded checks pass: frontend **2,904 tests**, backend **1,385 unit/SQL
and 94 HTTP integration tests**, queue **279 tests**, and standalone Chromium
**65 browser checks** with no skips/retries. Formatting, lint (existing unrelated
warnings retained), both frontend type projects, backend/queue types and builds,
workstream preflight and the production standalone build pass. The release guard
and existing footer tests pass; no footer activation is committed.

The final target refresh is `46ce5d92` (#371 backend-only integration). Integrated
checks ran at `4756761b4c612c4f4174ce814be14fc4e4ea5279`. The clean browser build
is `75ee1742535b68fc0b5f09dc658f303622fa3cd4`; its frontend git tree
`1610fe79b9d0bd991ecf859a416ee85fef81dbcb` is identical after that rebase.
The verification bundle retains this exact browser source as a Git bundle,
source provenance, full-page captures and final logs. No deployed SHA is claimed.

The concurrent final frontend run hit the pre-existing Mesh dynamic-import
5-second timeout. Isolated Mesh passed in 1.2 seconds; the full two-worker suite
then passed without competing builds. No timeout, test or hook was changed.
Representative full-width English dark and mobile Japanese dark captures were
inspected for hierarchy, wrapping and clipping; this is not exact-board parity.

Release acceptance remains blocked on #409, native/global prototype proof,
current design comparisons, named/dates/corrections for all six languages,
native screen-reader/real zoom/full-target review, and complete pagination/link
and deployment-specific SEO checks. No accepted exception. The MR stays Draft
and the issue status stays unchanged. Remote CI is **not checked**; no remote
job was manually triggered, retried, approved or watched.

Human release jobs, only after blockers: shared `app-preview`, `production`
after promotion, and `weblate_screenshots`. Untouched, no new operations step.

## Repeatable checks and evidence boundaries

```sh
CYPRESS_BROWSER=/path/to/chromium pnpm --dir frontend test:global-notes-release
pnpm --dir frontend test src/tests/lib/globalNotesRelease.test.ts src/tests/components/Footer.test.tsx src/tests/lib/footerContract.test.ts --maxWorkers=2
```

The release command builds Next with the fixture API address, copies public/static
assets into its standalone tree exactly as the production Dockerfile does, and
runs the existing first-page suite plus the release matrix. It owns loopback ports,
its API server and Next child, then tears them down. The command defaults to
Electron; this run explicitly selects installed Chromium. Electron parity is not claimed. The dedicated release
config gives the native window enough width for 1536px capture; a narrow runner
window can crop an element screenshot even when runtime overflow checks pass.
The 48 locale/width/theme combinations each protect a requested variant, not 48
independent linguistic approvals. Browser API role stubs prove presentation only;
PostgreSQL HTTP tests separately prove authorization against multiple DReps.

Test-first proof: the release-record test failed when its evidence file was absent.
A temporary local flag mutation then failed on the outstanding checks/languages;
the real flag was immediately restored to false. No activation is committed.
The initial whole-document raw-HTML heading assertion was corrected: Next streams
inert loading fallbacks alongside the settled page. Extraction uses the global
reader root, while the browser asserts exactly one hydrated h1 and h2/h3 order.

Before first push the branch was rebased onto refreshed target `884a077e`.
The target brought #352 and #372, including the three proposal fixture typing
repairs found in the initial baseline; this run's equivalent repair commit was
dropped. The delivered diff contains no proposal changes. The first six-worker
frontend run exposed a draft-persistence timing failure; its isolated rerun and
the complete two-worker suite passed without changing that test or its hook.
Backend tests need isolated database URLs for all SQL families, a separate app
database with migrations, loopback Redis and a disposable GovTool encryption key
for whole-app tests. Unit tests deliberately omit network configuration to test
unconfigured fail-closed behavior; whole-app tests set it explicitly. No live
credential, remote database or chain provider is used.

The native-viewer attempt and read revision 3089 are recorded in durable
[prototype evidence](https://qm.2lovelaces.io/files?file=d2fb9b81c2904871ac6c7521e55c3585).
There is no loaded-frame screenshot: frame loading and capture both timed out.
The previous 1856 inventory and footer-to-list pass are preserved, not re-approved.
No design source was mutated. Final board-parity/header/date/loading and page-17
overlap review remain blocked; the canvas report is not a runtime CSS diagnosis.
`impeccable-design` was unavailable; no use of it or final design approval is claimed.

Native Chromium/Playwright checks against the standalone fixture build separately
executed Tab from Sign in to the first author, Enter and Space to open sign-in,
Escape and focus return. Reduced-motion emulation matched the media preference
and had zero running animations in the global reader subtree. A 320 CSS-pixel
viewport reflowed without horizontal scrolling. These results do not establish
actual 200%/400% browser zoom, screen-reader speech or all interactive target
exceptions. The retained release Cypress suite is the durable regression path;
`native-keyboard-motion.json` in the verification bundle records the independent
bounded execution and revision.

Cypress's `cy.press(Enter)` did not synthesize button activation in this runner,
although independent native Playwright Enter passed. The retained Enter regression
therefore sends Chromium's native `Input.dispatchKeyEvent` keyDown/keyUp with
Enter/code 13 and carriage-return text through Cypress's existing debugger
transport. It still requires a visible dialog and Escape/focus return; no assertion
or key case was skipped. A focused reuse of the unchanged standalone application
build proved both key cases before the final clean-source full run. Full-page
captures avoid the element-screenshot subject race and preserve shell/footer
context; all layout and semantic assertions remain unchanged.

Durable final [verification bundle](https://qm.2lovelaces.io/files?file=03ad22379d494528b1f650bfdfb0f3bf) contains 57 full-page captures,
source/tree provenance, the exact browser-build Git bundle, native motion/keyboard
results, final checks and the documented concurrent-load failure/retest.
