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

Reference render: linked default 1280/light Penpot board rendered read-only with Penpot's renderer at revision 3287; saved reference Files `17a111c6770c48a7941ce27bb50cc0e1`. Comparison caught the title-link colour and source mark: restored action-primary links and square source badges (info on mainnet, warning on Preview). Current shared font/format preferences are used rather than reproducing the design renderer's fallback fonts or hard-coded sample date/amount formatting. Complete pixel parity and native assistive-technology/device approval are not claimed.

## Final integration and review

Rebased before first push from b37c47d onto release/2.0.0 a3e00bd; retained both additive changelog entries. Latest target fetched again and unchanged. Final correction gives the no-group dash a named symbol role (a generic span's name is not reliable for assistive technology), covered by a failing-then-passing semantic regression. Positioned rows/cards explicitly retain the shared raised surface. No new widget, dependency, infrastructure or API contract.

Shipping-source checks: all 335 frontend files / 3,172 Vitest tests pass, four workers (maximum six in earlier full run; no more than eight overlapping test workers). Production Next build, full frontend formatting, application/Cypress typecheck and full lint pass; 81 unchanged legacy lint warnings, zero warnings in changed list code. Production Cypress list suite: 13/13, no retry/force/skip. Final full-page screenshots at 375/768/1280/1536 in both themes were captured additionally with local Playwright Chromium, because Electron's screenshots crop a 1536px test viewport to its native 1280px window. All eight captures report scrollWidth equal to viewport width and the intended theme. New final source is rebuilt; no stale build is claimed. No backend/queue, unrelated Cypress suites, live wallet or deployed service acceptance is claimed.

Reproduce: install pinned dependencies and use Node 26.13.1; run frontend format/lint/typecheck/test --maxWorkers=4. Build with the loopback fixture origin NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19460, then run pnpm test:action-list-browser. That command starts/stops the fixture and standalone servers. For full-width captures, serve the same standalone build alongside startArchiveFixture, set a Playwright viewport, save v=1/theme/governanceActionView preferences before navigation, wait for the real search field and document.fonts.ready, then fullPage screenshot. Dispose of both listeners after capture. Synthetic fixture records are not a live-chain comparison.

Inline lido-pr: OCR 1.13.13 selected 27 files; every reviewable and excluded test/data/doc file reviewed against the repository's rules and simplicity/security/conformity/reuse/performance/safety. No remaining implementation findings; graph coverage remains unavailable as above. Reference rendering and final implementation review are bounded evidence, not native-screen-reader, Safari/device, linguistic or full pixel-parity approval. English-only strings and rich recovery/stale/drop states retain their separate owners (#425/#418).

GitLab exposes no native Status widget for #417 (widgets read back, status type absent). Its development board uses labels; preserve issue labels under this run's explicit no-label-mutation guardrail rather than silently changing them. The MR may be Ready while that workflow transition is left for a person.

Rollout: after review/merge, a human runs app-preview when DEPLOY_WEBSITE=true and checks the live list against the indexed API. production is a later manual promotion on main; weblate_screenshots is optional/manual/allow-failure, not a translation approval. No remote job was triggered/retried/watched; remote CI is not checked. Routine release deployments are shared and not billed here; allow one five-minute feature smoke check. Local servers are stopped after evidence capture; isolated source/temp files are removed only after every commit is pushed and the handoff is saved.
