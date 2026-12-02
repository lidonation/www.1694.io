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
