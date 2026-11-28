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
  is malformed. Recorded deployment: `1b7e6ddf4d9e8d141e2419ebc137b7e0b8d6643c`.
  This is not the new branch's deployment or proof of source parity.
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
  remote CI retries/watches were performed. Keep the MR Draft while these
  acceptance limits remain.
