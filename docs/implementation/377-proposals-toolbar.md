# Proposal list toolbar (#377)

Started 2026-12-02T20:47:31Z. Target release/2.0.0.

## Requirements and contracts

- R1: URL-only search, sort, order, filters and page; replace for edits, reset page to 1; pending edits compose and external navigation cancels pending search.
- R2: On chain first; group record supplies every other filter; multi-value filters use comma-separated values. Poll sorts only for DRep-poll mechanisms.
- R3: Shared FilterSheet extracted from DirectoryFilterSheet, not a second dialog. Below 1024 sheet, 1024 row menus, 1536 named 304px rail; h2 Filters and named fieldsets, 36px checkbox rows, other targets 44px.
- R4: Filtered count plus cycle submitted-not-imported context; hidden Proposals h2. Summary/cycle totals stay scoped only to group/cycle.
- R5: Public server CSV download, no page/large-list request, pending guard and announcement, retry on failure.
- R6: Twelve cards per page, last-page correction, shared UI Pagination with crawlable preserved-query anchors; 1/2/3-column cards at 0/768/1280.
- R7: UI SDK behaviours and tokens, English messages from the start; existing noindex policy for query variants retained. Readable server-rendered cards and pagination, including errors and empty results.

Shared contract: FundingToolbarGroup {slug, name, cycles, filters[{key,label,values}], mechanism.kind}; proposalQuery(address, changes) returns a URLSearchParams with page=1; filter options and sort availability derive from this record. FilterSheet is a controlled shared Modal shell; each consumer owns pending choices while open, supplies controls and applies atomically or discards on dismissal. The directory retains its existing total request/radio/retired semantics.

## Sources and decisions

Read ticket 377, comments and linked work items 245/254/293/369/370/376/382/389/390; spec09 sections 3/4.2/6/15; root AGENTS/CLAUDE, CONTRIBUTING, frontend README, release stack decisions and implementations 293/370. Root .claude constitution/spec locations referenced by CLAUDE are absent in this release; tracked docs/specs apply. UI SDK beta.10 installed guidance and component docs govern behaviours. GitNexus index covers the old proposal route, not the current directory sheet; supplement impact/diff with local callers and regression tests.

376 / !796 was unmerged at discovery but merged while this work was running. The branch was rebased onto release a3e00bd2 and integrates the real ProposalGroupCard and ProposalFrameSeed, preserving mandate/summary/figures slots. The group's controls stay in its card. The frame's public runtime schema and server reader are reused rather than creating duplicate contracts. Search/filter changes leave both cycle-detail and freshness requests cached by group/cycle. Actual summary cards remain #371; only its stable slot exists in the frame. Translations #389 and Preview/native acceptance #390 remain separate. English messages use the established feature-scoped translation-hook pattern. No merge/deploy or remote CI watch.

Last-page corrections update both the client URL and server canonical. Existing genuine governance-action detail anchors remain crawlable. Source record IDs are on-chain hashes, not legacy numeric GovTool proposal IDs: do not fabricate internal numeric proposal links. Rebuilt proposal detail/card navigation remains the #378/#379 work.


Penpot get-file inspection timed out; textual spec and installed token/component system remain available. Do not claim pixel parity from metadata alone.

## Verification and maintenance

The portable CI smoke spec is `cypress/e2e/Proposals/toolbar.cy.ts`. The deterministic acceptance suite is `cypress/fixturesBrowser/proposalToolbar.cy.ts`, outside the general backend-backed inventory, following the repository's fixture-browser convention. `pnpm test:proposal-toolbar` runs both through the shared production runner and a loopback-only catalogue/list source on ports 23770/23771. Build first with `NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:23770`. The fixture suite explicitly permits only this harness's list/catalogue endpoints; the global unstubbed-API guard remains active for everything else. The runner also extracts cards and pager hrefs from four raw HTTP pages before Cypress runs.

Search/filter edits use `replace`; pagination uses real query-preserving links. Pending URL acknowledgements are composed rather than overwriting later edits. Group/cycle transitions use the existing scope helper and the same pending queue. Cycle-detail/freshness keys use URL scope while the list is pending, so cycle data neither refetches nor disappears. The shared modal's opt-in `largeTargets` is used only by FilterSheet: its close/apply controls are at least 44px without enlarging 36px checkbox rows or changing other modal callers.

Local verification after integrating the merged frame: frontend 335 files / 3,177 tests plus 96 focused final regression tests; backend 1,451 tests and 103 HTTP/SQL integration tests; queue 285 tests and two live BullMQ smoke tests. All package format, lint (warnings only), type checks and production builds are included in the release gate. The production toolbar harness checks ten browser scenarios and four raw-HTTP pages. Native/Preview acceptance is not claimed. The isolated backend SQL database is bootstrapped with the same migration list through a fresh TypeORM DataSource because the existing CLI configuration initializes its exported DataSource before the migration command initializes it again; no migration or CLI source changes are included here.
