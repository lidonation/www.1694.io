# On chain list (#417)

Started 2026-12-02T21:30:12Z. Branch/target: release/2.0.0.

## Requirements and slices

- R1: Server-render heading, lead, Learn link, network source/freshness, count and useful public rows from the validated #413 API. No fabricated freshness.
- R2: Search title/ID/hash, seven type/five status choices, four sorts; shared #416 URL parser/writer; reset page on discovery changes, clear q/type/status while keeping sort; history restores the view.
- R3: Shared Table, five columns at >=1024px; two-column cards at 768px and single cards below; original title (2/3 lines), fallback, type/status/date, unparsed group/cycle/mandate, exact withdrawal formatting.
- R4: Whole row/card native internal link, title first and separate copy second; copy canonical full ID, show/announce confirmation; never follow external-view preference.
- R5: Ten-row pager, crawlable locale-prefixed anchors; compact below 768px. Bounded query indexability using shared public metadata; no locale alternates for English-only body.
- R6: Durable semantic, keyboard, clipboard, URL, SSR, responsive browser and axe checks in both themes; local affected-package verification and inline review.

Slices: shared opt-in contracts (R3/R4/R5); list/toolbar/server integration (R1–R5); browser acceptance, review and handoff (R6).

## Grounding and decisions

Read ticket and all nine system comments, directly linked #413/#416/#418/#425, spec 14 sections 3/4/8/10/11, #413/#416 implementation handoffs, root agent/contribution/readme guidance, frontend README, release stack decisions and CI. The isolated tracked checkout has no .spec or .claude/docs constitution/specs, no nested agent guides and no external task path. Existing current docs/specs provide the spec. Consulted SDK installed skill/index and interface/testing/agent guidance; Modern Web Guidance responsive-table; project tokens, formatting, directory toolbar/results/table/copy and public metadata/proxy patterns. Impeccable skill unavailable; using existing approved design, not inventing a redesign.

Penpot get-file read-only API: file 567e025f-9099-812e-8008-f346ae1e37b3 revision 3287; page 25, default/search/filtered 1280 light boards named in ticket inspected. Their content/order matches spec. No design source mutated; rendered parity not yet claimed.

Question window: target is fixed by ticket; asked for scope exclusions/naming, default full #417 and OnChainActionList. Detailed recovery/stale/drop states belong to #418; translations/community approval to #425. Provide honest minimal empty/unavailable text, never substitute fixture data on the public page. No backend/indexer/chain/deployment changes.

GitNexus query/impact attempted for Table, ActionId, list page and qualifyAlternates: current symbols absent, risk UNKNOWN. Supplement with direct callers and shared primitive/proxy regressions, never claim a clean graph assessment. Table and ActionId changes are opt-in, defaults unchanged. Retain noindex for detail/votes and untranslated locales; default English list pages may index only when successfully read. Search/filter/nondefault sort remain noindex, normalized page links stay self-canonical (directory policy).

## Implementation verification

Shared contracts failed first on the missing canonical helper, then passed (63 focused shared/reference tests). Initial full frontend suite: 330 files, 3,142 tests, six workers, all pass. Typecheck and changed-file ESLint pass. Shared options remain opt-in; directory default flex cards retained.

List tests failed first on the missing component, then passed: five-column facts, original cycle and title fallback, exact shared amount/date formats, separate full-ID copy, discovery reset/clear preservation, agent-visible controls, Escape/focus and axe structure in both themes. Voting deadlines and all terminal-date selections have an additional regression. SSR tests cover raw HTML action and pager anchors, direct normalized filter state, noindex filters/untranslated/outage/empty/out-of-range views. Proxy keeps detail/votes noindex and never invents locale alternatives. English-only message keys are explicitly tracked against #425, matching the existing #479/#483 pending-page translation pattern; no English-copy or glossary baseline was expanded.

Production build passes. Full list-inclusive suite exposed two regressions: the governance presentation boundary forbids direct environment reads (network is now passed by the server page), and #416's placeholder assertion needed to distinguish the content-ready list from still-empty detail/votes. Both corrected with retained regressions; no source/format/keyboard rules weakened. Full lint: zero errors and 81 unchanged legacy warnings; new list code has no warnings. Modern Web Guidance's semantic table header principle is reused through Table; explicit viewport breakpoints from spec 14 override its generic container/stacking example.

GitNexus detect_changes cannot inspect this isolated checkout: its server indexes /data/gitnexus/repos/voltaire/www.1694.io, not the sandbox workspace. Treat the graph coverage as blocked, supplement with full diff/caller checks, not a clean graph report.

Browser acceptance: 13/13 production Cypress checks pass, including raw response action/status/next href, direct filtered canonical, search/status/page/open/Back/reload/clear-sort journey and ten viewport/theme combinations (375/768/1024/1280/1536, light/dark). Each combination exercises menu keyboard/Escape/focus, copy without navigation, native link through card/row padding, layout overflow, and real-browser axe including contrast. GovTool is saved as the action-view preference; links still open this site. Test data is explicitly synthetic and only served by the loopback fixture API. Public pages never import or substitute it. Ten implementation screenshots were inspected; a 96px inherited frame gap before the lead was corrected to 12px for the list alone. Final rebuilt-source/browser acceptance follows integration.

Harness corrections did not weaken acceptance: restrict SDK native-form fallback controls and pagination items out of visible-result selectors; inspect actual streamed HTML rather than the shell's temporary main fallback; dispatch Escape to the active option without Cypress first clicking the listbox; target 20px inside rounded card padding rather than the transparent corner outside its border. No force clicks, retries or skipped checks.

Native association safety: current GitLab docs say manually linked Work items close on merge even without a closing pattern. Do not create that relationship. Use a documented non-closing Related to/Refs mention, verify related_issues identity and an empty closes_issues response after MR creation; no native branch association is claimed. Project auto-close is enabled and no setting is changed.
