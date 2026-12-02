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

Pending execution. Individual checks and human approvals will be recorded without
upgrading blocked or not-run entries into passes.
