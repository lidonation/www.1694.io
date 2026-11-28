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
