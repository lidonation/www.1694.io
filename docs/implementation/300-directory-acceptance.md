# Directory acceptance (#300)

Target: `release/2.0.0`. Contract locked 28 November 2026. Sources: work item
#300 and its approved SEO directive, current spec 05 sections 8-10/13-15,
release stack spec 07, browser CI spec, root AGENTS/CLAUDE and the established
#291-297 directory tests. Historical `.claude/docs` constitution/spec paths are
absent; current `docs/specs` supplies the applicable guidance. Linked source
bodies and comments were retrieved; wider profile/activity/Notes acceptance
matrices are contextual, not extra implementation scope.

## Requirements

| ID  | Acceptance                                                                                                                       | Retained verification                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| R1  | Twenty-four rows, long/non-Latin names, extremes, absent metadata and automatic options; 320/375/768/1024/1280 px in both themes | Fixed production fixtures and separate public Preview matrix                 |
| R2  | Native 200%/400% zoom and browser text-only enlargement                                                                          | Human browser gate; viewport or CSS scaling is not equivalent                |
| R3  | Keyboard operation, dismissals/focus return, page-count focus                                                                    | Existing SDK browser tests plus keyboard journey and semantic assertions     |
| R4  | Search/filter/sort/page/profile/back preserve discovery state, scroll and row focus                                              | Desktop/phone journey; full restoration blocked on #298                      |
| R5  | VoiceOver and NVDA announcements                                                                                                 | Human assistive-technology gate; axe is not equivalent                       |
| R6  | Actual tinted automatic/Your DRep row text reaches 4.5:1 in both themes                                                          | Browser-composited color check, not token comparison                         |
| R7  | Preview list and page-change timings with full data                                                                              | Bounded public reads and measured browser response; no API optimization here |
| R8  | Each of the sixteen spec section 10 decisions built or explained                                                                 | Audit table with source/test references                                      |
| R9  | Current Cypress specs and desktop/phone end-to-end journey, no obsolete table assertions                                         | Dedicated production browser harness plus active browser suite               |
| R10 | Whole-directory axe, default/filtered/empty/error, no serious/critical findings                                                  | Production-build fixed fixtures, including global shell                      |
| R11 | Raw HTML vs hydrated content, metadata/canonical/locales, crawlable profile links, statuses; 390 px/outline                      | Production fixtures; separate Preview deployment provenance                  |
| R12 | Format/lint/types/unit/integration/build, inline full-diff review                                                                | Full local package checks; CI not checked remotely                           |

## Boundaries and decisions

- Read-only public Preview checks. No wallet transaction, remote data reset,
  deployment, manual CI trigger, retry or watch. `app-preview` and `production`
  remain human-operated under their existing rules.
- Preview is discovered in `chart/values.yaml`; GitLab's registered external URL
  is malformed. The first recorded deployment was
  `1b7e6ddf4d9e8d141e2419ebc137b7e0b8d6643c`; a later read recorded
  `e10af41a2b6cd270458884d56a32b5c915de3fd7`. These are not deployments of
  this branch or proof of running-image parity.
- #298 owns profile breadcrumb, scroll and focus restoration. Do not implement
  that dependency twice or turn an observed failure into a passing assertion.
- Native zoom/text-only and actual VoiceOver/NVDA cannot be proved by this Linux
  headless environment. Keep these acceptance rows open; do not label axe,
  viewport changes or text-spacing overrides as those checks.
- Preserve the established four-row fixtures and their independent regression
  tests. Add a distinct twenty-four-row acceptance fixture rather than changing
  their meaning or silently broadening standard live-network tests.
- No indexation/canonical/locale policy changes in this acceptance ticket.
  Assert the existing public metadata contract; report differences separately.
- No arbitrary speed budget. Record public latency conditions and counts; only
  raise an API follow-up if measured loading dominates the page change.
- New browser cases run serially per browser context; independent package tests
  use six workers or fewer, never more than eight total.

## Sixteen design decisions

This audits spec 05 section 10 against the release baseline. "Built" describes
implementation, not full human acceptance or a deployment of this branch.

| Decision                           | Result                  | Evidence or remaining limit                                                                      |
| ---------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------ |
| 1. DReps title and lead            | Built                   | DirectoryFrame, directoryFrame browser spec                                                      |
| 2. Five governance figures         | Built                   | DirectoryFigures, directoryFigures browser spec; unknown source values stay unknown              |
| 3. Row from 1024 px, sheet below   | Built                   | DirectoryToolbar; 375/1280 journeys and breakpoint tests                                         |
| 4. Named sort and heading sort     | Built                   | Toolbar and directoryList browser specs; URL sort preserved                                      |
| 5. Cards/table breakpoints         | Built                   | 320/375/390/768/1024/1280 acceptance plus existing 767/1023 boundary cases                       |
| 6. URL alone owns state            | Built                   | directoryState unit tests, toolbar tests and Back URL journey; no remembered filter restoration  |
| 7. Votes figure, plain name link   | Built                   | DRepsTable and 24-row acceptance fixture                                                         |
| 8. Read full ID in place           | Built                   | DirectoryDRepId browser/unit tests; keyboard panel and selectable ID                             |
| 9. Row-local announced copy        | Built                   | directoryId and DirectoryDRepId tests; actual AT announcement still a human gate                 |
| 10. Automatic-option explanation   | Built                   | Both automatic options in acceptance fixture; no person-only ID controls                         |
| 11. Designed paging/empty/error    | Built                   | directoryStates browser spec; recovery actions and whole-page axe                                |
| 12. Flag stale data                | Built with source limit | Existing freshness tests; Preview reported unavailable update time, not invented freshness       |
| 13. Unavailable versus absent name | Built                   | metadataStatus fixture and directoryStates 4/5-of-page warning boundary                          |
| 14. One ellipsis, 13/5 ID          | Built                   | drepListIdentity unit tests and directoryId browser spec                                         |
| 15. Automatic row theme            | Built                   | Both themes and browser-composited automatic-row contrast                                        |
| 16. Your DRep or off-page note     | Built                   | directoryDelegation and session-isolated contrast fixtures; real-wallet acceptance remains human |

## Reproduction

Run from `frontend` with the repository's pinned Node and pnpm versions:

```sh
pnpm test:directory-browser
DIRECTORY_SPEC=cypress/fixturesBrowser/directoryAcceptance.cy.ts pnpm test:directory-browser
```

The default command builds production code and runs all dedicated directory
specs with zero retries. Its loopback API has separate known/unknown profile
responses, a 24-row first page and a distinct second page. The existing smaller
fixtures remain independent. `DIRECTORY_SPEC` narrows a diagnostic run only;
there is no retained build-skipping option.

The optional public audit is not part of ordinary offline CI. Read the current
Preview deployment SHA from GitLab first, then set it explicitly:

```sh
DIRECTORY_PREVIEW_DEPLOYMENT_SHA=<recorded-40-character-sha> pnpm test:directory-preview
```

It makes public reads only, uses no wallet/session credentials, captures API
elapsed time/count/size, checks raw English/German metadata and anchors, then
runs the real-data viewport matrix. Output goes to the ignored
`cypress/results/directory-preview/`, or `DIRECTORY_EVIDENCE_DIR`. Any failure
keeps a nonzero exit; the runner gathers remaining evidence rather than hiding
an early failure. A deployment record is not an attestation of running image
contents. Record a changed deployment separately, never overwrite its evidence
with a passing result attributed to the earlier SHA.

For the ordinary active Chrome suite, use the repository's production runner
from the repository root:

```sh
node ci/run-browser-tests.mjs
```

This uses its existing active inventory and configured retry policy. It is not
remote CI. The dedicated suite covers additional fixed-fixture states outside
that inventory. Viewports emulate layout sizes, not physical mobile devices.

## Verification boundaries

- The dedicated production run passed 108/108. A final focused acceptance run
  passed 24/24 after strengthening the contrast guard to prove a normal sample
  passes before transparent currency text fails at the 4.5:1 threshold.
- Whole-page axe covers the shell as well as the directory in default, filtered,
  empty and error states, in light and dark. It found a label-in-name mismatch on
  named shortened-ID triggers. The visible ID now directly names that control;
  the DRep name is secondary descriptive context. Copy behavior is unchanged.
- Contrast uses browser-resolved colors composited through actual ancestor
  backgrounds on a canvas, including alpha tints and visible currency glyphs
  hidden from the accessibility tree. Background images or opacity groups fail
  closed and require pixel inspection. This is not a token-only check or an
  assertion about antialiased glyph-edge pixels.
- Search, filter, sort, distinct page data, profile entry and Browser Back retain
  the URL at phone and desktop sizes. #298's breadcrumb, return-row focus and
  saved scroll-position behavior are not supplied by these assertions.
- Native 200%/400% zoom, browser text-only enlargement, VoiceOver and NVDA remain
  unverified. Do not replace these with viewport resizing, CSS scale or axe.
- No performance percentile or agreed speed budget is claimed. The observed API
  reads overlap the five-second server directory timeout. A follow-up draft is
  prepared for a human; API optimization and remote infrastructure changes are
  outside this change.
- No indexation policy changes, wallet transactions, manual deployments or
  remote CI retries/watches were performed. The automated coverage was merged
  to `release/2.0.0` at the owner's request; #300 stays In Review until these
  human acceptance limits are closed.

## Recorded results, 28 November 2026

- Frontend: 1,430 unit tests in 163 files; final unit, type, lint and format
  commands pass. Lint retains 159 pre-existing warnings. Production build and
  the 108-case dedicated directory suite pass. The final ordinary production
  Chrome discovery spec passes 6/6 after the browser fixture was made page-aware;
  it no longer relies on server seeding to supply page two.
- Full active Chrome attempt: 30 specs completed, 382/384 tests passed. The two
  failing discovery fixture cases were corrected and subsequently pass in the
  6/6 run above. The run then stalled in `sessionEnded.cy.ts` after its first
  viewport case. It was stopped after several minutes without progress, not
  reported green. The three not-yet-started active specs separately pass 20/20
  against the same production build. The session-ended/full-run gate remains
  incomplete. No test or hook was disabled to conceal it.
- Backend: 751/751 unit/SQL tests and 12/12 focused activity HTTP integration
  tests pass using an owned disposable PostgreSQL instance. Full backend E2E
  still fails the legacy app bootstrap (raw TypeScript enum/Redis timeout) and
  the empty claim suite. No backend code changed. Queue: 125 pass, three existing
  optional skips. Backend/queue format, lint, types and builds pass, with their
  existing warnings retained.
- Initial live audit: 8/15 browser cases passed; five HTTP 503s, two row-timeout
  cases and one raw English response without profile anchors were retained.
  The deployment record changed between that audit and the later read, so
  these observations are not attributed to one attested image.
- Separate `e10af41a` audit: 14/15 browser cases passed. All tested sizes/themes
  loaded except 390 px light, where rows were not found within Cypress's four
  second command timeout. This is not proof they could never load. Both raw
  English/German responses had metadata, locale links and profile anchors.
  API reads over 15,581 records returned 24 rows and took 4,678 ms (page one),
  3,765 ms (page two), and 3,311 ms (ascending power). The observed browser page
  transition was 1,741 ms including Cypress command overhead. These different
  measurements do not establish a percentile or isolate server CPU time.
- Browsers: Cypress Electron/Chromium 150.0.7871.250 and Chrome for Testing
  158.0.8127.18 on Linux. All phone sizes were emulated viewports, not physical
  devices. Native zoom/text-only and VoiceOver/NVDA remain human gates.
- Inline review covered all 18 changed files, including OCR-excluded fixture,
  unit-test and README files. OCR 1.13.13 supplied file rules. The shared graph
  did not index this temporary checkout; its empty change report is not impact
  proof. Local caller and full-diff review supplied the scope check.
- Remote CI was not checked. `app-preview` and `production` remain untouched
  manual jobs for a human after the recorded gates are satisfied. The issue is
  not moved to review. Time is not logged: this corrects existing acceptance
  behavior and tests, conservatively classified as a fix.
