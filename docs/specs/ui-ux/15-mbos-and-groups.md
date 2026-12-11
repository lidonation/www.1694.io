# 15 — MBOs & Groups: directory and group detail

Design specification for [#362](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/362). **Design only.** No application routes, schema, seeds or integrations are implemented by this document.

| | |
| --- | --- |
| Ticket | [#362](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/362) |
| Status | Prepared for design and language review; frozen native revision 2242. Graph, catalog parity and named visual checks are recorded in section 13. The r2244 copy repair is now rendered on all 54 boards: the last 7 boards (35 nodes) were captured at source r3394 on 6 December 2026 with 0 text nodes outside their box ([#537](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/537)). Human language review and MR approval remain pending. No accessibility conformance is claimed; the built pages' checks are in the [#537 verification record](../../implementation/537-mbo-groups-verification.md) |
| Code baseline | Fetched release `d717a1c4690730d15b3b76eb5f62a04a1c045844` (the !602 merge commit; !602 source head `4301658acb24e9b0a4d3a569d1b5e94a64c917fb`), 26 November 2026; documentation-only update, not an application audit |
| Governing references | [Brief](01-redesign-brief.md), [shell and tokens](03-design-system-and-shell.md), [budget processes](09-budget-proposals.md) (S09), [governance actions](14-governance-actions.md) (S14) |
| Research | Primary sources and historical evidence described in section 9. Research read 19 November 2026, epoch 668; later S09 decisions, including 21 November corrections, take precedence |
| Design source | [Penpot page 26](https://penpot.2lovelaces.io/?screen=workspace&team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=fecf267f-5927-5e07-9ba8-3f2bd9a5c13e), frozen revision **2242**, 428 root boards / 50,566 objects. Current evidence and optimized viewing copies: section 13; sections 11–12 retain dated earlier-pass evidence |

## 1. Job, scope and boundaries

A visitor follows the footer's **MBOs & Groups** link to understand who receives funding for their own work, who administers funding for others, how a project relates to an organisation, and where to examine its awards, payments, delivery and sources. No wallet is needed. The main journey is directory → group detail → the group's budget records. A second journey is Amaru → PRAGMA → Amaru, without merging their identities or money.

In scope: an extensible public directory with kind and funding-role filters, one detail route per entry, sourced identity and relationships, own-project funding history for recipients and an applicable funding-process summary for administrators, with links to existing proposal/action designs. The initial five researched identities are not a directory limit. Sections 12–13 record the approved recipient expansion, sample-data boundary and completion coverage. All page content is read-only.

Out of scope: entity registration, ownership claims, wallet proof, editing and verification (#364); membership applications hosted by a group; new voting or grant-submission UI; live membership counts; cross-group treasury totals; new budget mechanisms. The four funding processes and their proposal/award pages remain S09's responsibility. Governance-action links obey S14 and the existing Governance action view preference.

**Entity boundary:** a directory record answers “what is this group’s relationship to funding — recipient, administrator, both, none or unresolved?” An entity profile answers who an organisation/person is and, separately, who may manage that profile. An optional curated entity-profile reference does not replace this route. Wallet control is not organisation verification, proof of authorship, endorsement, or permission to edit. No “Claim group”, “Verified organisation” or connect-wallet prompt is added here. Do not invent an entity-detail URL before #364 establishes it.

## 2. Information architecture and proposed decisions

The directory route and footer-only entry are established in S09/S03. The detail route and directory controls below are **new proposed decisions for #362**, not claims about existing implementation.

| Route / state | Contract |
| --- | --- |
| `/cardano-mbos-groups` | Directory; browser title “MBOs & Groups · 1694.io” |
| `/cardano-mbos-groups/<slug>` | Detail; title “<Name> · MBOs & Groups · 1694.io” |
| `?kind=mbo`, `?kind=dao`, `?kind=group` | Directory filter. Absent means All kinds. Internal kinds are MBO, DAO, Group; displayed badges can be more specific |
| `?q=<text>` | Directory name search (including curated aliases), trimmed, case-insensitive. Does not search unpublished research or source-page text |

Proposed defaults: alphabetical by published name; no ranking or money sort. Search, kind and funding-role filters combine with AND. The original five-entry kind counts are historical fixtures, not hard-coded defaults; current counts are data-driven. Recipient expansion adds the explicitly unverified TxPipe sample, not an assertion of a sixth verified funding record. Counts describe **directory entries**, never all Cardano organisations or all funding programmes. No separate “active” filter without a supported definition.

URL state is authoritative, never restored from local storage. Typing replaces the current URL; explicit kind changes make a navigable history entry. Back restores the query/filter. Clear search leaves kind; “Reset filters” clears search and all active directory filters. Unknown kind is removed by URL replacement with an inline notice, “We could not recognise that kind; showing all kinds.” An unknown slug is a real not-found page, never silently Intersect. Proposed slugs have no automatic aliases from historical research identifiers; introduce redirects only for URLs actually shipped.

Breadcrumbs: Home / MBOs & Groups; detail adds the group name. Keep the shared header unchanged and use the existing footer link, not a new primary navigation item. Detail's “All MBOs & Groups” goes to the unfiltered directory; browser Back restores the originating filtered directory. Locale switching preserves slug, query, kind, role, origin and approval state.

### 2.1 Initial researched identities and processes (not a recipient limit)

| Name / slug | Stored kind → visible badge | Directory description | Own funding process |
| --- | --- | --- | --- |
| Intersect / `intersect` | MBO → Member-based organisation | Runs annual Cardano budget processes. | Yes: per-proposal, S09 `intersect` |
| PRAGMA / `pragma` | MBO → Member-based organisation | Supports open-source Cardano software; does not receive, administer or deploy project funding. | **None**; do not copy Amaru's cycles or figures |
| Amaru / `amaru` | Group → Open-source project | An open-source Cardano node written in Rust. | Yes: per-proposal, S09 `amaru`; project maintainer committee administers its funds |
| Cardano Builder DAO / `cardano-builder-dao` | DAO → DAO | A member DAO of Cardano builders, with one member, one vote. | Yes: lump-sum, S09 `cardano-builder-dao` |
| AlphaGrowth / `alphagrowth` | Group → Company running a programme | Runs Cardano PRIME, a Cardano growth programme. | Yes: lump-sum, S09 `alphagrowth` |

Amaru displays **A project of: PRAGMA** with an internal detail link. PRAGMA displays **Related project: Amaru**; this is not a complete inventory of PRAGMA's projects. AlphaGrowth's process can name Intersect as Constitutional Administrator, without renaming AlphaGrowth or attributing its awards to Intersect's annual budget. Source every relationship separately. Inclusion is a curated starting set, not a badge of endorsement or a claim of completeness. Proposed directory introduction: “Explore organisations and groups involved in Cardano. See what they do, how funding works, and the sources behind the record.”

## 3. Directory design

Regions in reading order:

1. Shared shell and breadcrumb.
2. One `h1`, **MBOs & Groups**, introduction, and quiet, data-driven entry count and coverage line: “Inclusion is not endorsement.” Design sample entries are identified separately.
3. Labelled search field “Search names”; labelled single-select **Kind**: All kinds / Member-based organisations / DAOs / Groups. Add an independent **Funding role** select: All roles / Recipient / Administrator / Both. Origin and approval-route refinements must remain distinct; see section 12. Prefer the existing accessible select variant.
4. Results status (“5 groups”, localized plural), active-filter summary and Reset filters when needed; an accessible `h2` “Results”.
5. Identity cards in a list. Each has official logo or neutral fallback, linked `h3` name, kind badge, an independently sourced funding-role label, short description and optional relationship link. For an administrator, show funding model (**Per-proposal** / **Lump-sum** / **Not applicable — no own funding process**), current cycle label and status, and sourced per-card headline figures or explicit unavailable states. PRAGMA shows cycle and figures as **Not applicable**, never zero. If current-cycle dates are unresolved, show **Current cycle unavailable — dates not confirmed**, not an invented status; any older publishable snapshot must be labelled **Historical**, with its own cycle label and status. Do not imply that the newest publishable historical cycle is the current cycle. Name is the primary link; do not nest interactive links inside a whole-card anchor.
6. Coverage/provenance note and shared footer. Each card's source disclosure supplies identity source and checked date; a single directory-level date must not imply every entry was checked together.

Proposed layout: one column below 768 px, two columns from 768 px. Retain two columns at 1536 px rather than widening to three short cards; use the shell's content grid and margins. Cards stretch within a row, with natural text height and no clipped descriptions. Per-card headline figures are required by #362: use model-specific S09 meanings (for example, awarded and paid to vendors for a closed per-proposal cycle, or lump sum received and recipient distribution for a lump-sum cycle). Each figure retains cycle scope, source/read date and unknown/coverage qualifiers; when dates or evidence prevent publication, keep the labelled metric slot with a readable unavailable reason. No **directory-wide summed financial KPI**: unlike funding models and overlapping administration make an aggregate misleading. No circular rank, trophy or verification decoration.

## 4. Group detail design

The detail is one readable page, not a new tab system. At 1024 px and above, main content and a source/links aside share the shell grid (approximately two-thirds/one-third); below this, the aside follows the main content. No fixed-height panels or sticky element covering content.

### 4.1 Identity and context

Breadcrumb → one `h1` (name) → kind badge. The identity block is conditional:

- **Entity-linked:** show only name, kind and the entity-profile link in the identity block. Do not repeat its logo, description, official-site link or an About biography on the group detail; those belong to the entity profile. Link only to an established #364 route.
- **No entity link:** show the official logo (or fallback), plain description and “Official website ↗” with destination host available; sourced About context may follow. Keep the name beside the logo. Do not invent membership, founding-date or programme-count statistics.

Typed project/group relationships remain separate funding context in either variant, with their own sources; they do not duplicate the entity biography.

For a recipient-only entry, the primary content is **Funding for own work**, with own-project proposal/award history and evidence links (section 12); do not fabricate a process, mandate, redistribution metric or cycle selector. For an entry administering a publishable process, the main primary CTA is **View budget records**. It links to `/cardano-governance-proposals?group=<canonical-group>&cycle=<canonical-cycle>`, with both values from a published S09 cycle. For historical records whose exact cycle dates are unresolved, the handoff uses `/cardano-governance-proposals?group=<canonical-group>` without `cycle`; it must not expose an invalid selectable cycle. This is a group-only record handoff, not permission to publish an undated cycle. A separate “View all cycles” link may use S09's group default only when a valid default exists. The group page is not a second proposal browser.

### 4.2 Funding process: distinct variants

For entries with a verified applicable process, `h2` **Funding process** explains how decisions are made, then shows the reused group/cycle selector, state badge, sourced date line, ordered steps and concise decision-mechanism text reused from S09. This slice does not redesign or embed a new proposal voting/decision widget; proposal-level widgets stay on their existing pages. Do not imply that every group runs a DRep poll.

| Entry | Process explanation and meaningful content |
| --- | --- |
| Intersect | Annual process; individual proposals become treasury withdrawals. DRep poll and cycle-specific threshold from S09. Contract milestones are payments, not a new application cycle |
| Amaru | A project maintainer committee submits treasury actions and administers funds; each year's budget is its own withdrawal. No application CTA is evidenced |
| Cardano Builder DAO | Treasury lump sum, then awards through its member-voting process. Native labels are Round 1 / Round 2, not version numbers. “Member portal on Clarity ↗” is a secondary external link, not a guaranteed open application |
| AlphaGrowth | Treasury lump sum for Cardano PRIME; five-member Operating Group decides releases/awards. Programme link only; feedback form is not an application |
| PRAGMA | Intentional informative panel: “PRAGMA does not receive, administer or deploy project funding. Amaru has its own funding record.” Link “Explore Amaru”. No cycle selector, funding zeroes, mandate, error illustration or apply button |

A process can exist while no publishable cycle is available. In that case retain the truthful process explanation and source links, and show **“Cycle dates are not yet confirmed”** with “Current cycle unavailable — dates not confirmed.” Independently sourced historical records may still use the group-only handoff above. Do not render fabricated date lines, an empty selector, summary totals or a link to another group's default. This is distinct from PRAGMA's no-process state and from an API failure.

Any participation link is secondary, explicitly external and based on a verified destination and applicable cycle state. Intersect's historical “Take part at Intersect” destination requires rechecking; closed research does not authorize an “Apply now” CTA. There was no researched open cycle; any open-state design is labelled **Design-only sample — not a live cycle**.

### 4.3 Cycle record and source panel

For publishable cycles reuse S09's native cycle labels, newest-first configured ordering and state vocabulary (not started/open/closed/ongoing), plus exact start/end dates and their provenance. Cycle changes update proposed detail parameter `?cycle=<slug>` without losing group identity. Absent means newest published cycle with records. Invalid cycle falls back only to a valid published default, with a correction notice; otherwise use the dates-unconfirmed panel and omit the invalid cycle parameter. Historical record access must not make an unresolved cycle selectable. A detail `cycle` has no effect on PRAGMA and is removed with a notice.

Below the process, `h2` **Cycle figures** uses S09 funding-model-specific cards. The whole-cycle values do not change with unrelated directory search. Optional mandate reference uses the shared governance reference card and preference-aware links. A “Where this comes from” aside contains source links, checked dates, coverage limits, and an accessible source-comparison disclosure. Hide source returns to the caller state; record Back preserves its caller rather than jumping to a generic directory. Do not force a mandate card when none is evidenced. Avoid new charts in this slice; budget analysis remains S09.

## 5. Data and metric contracts

These are design requirements for later implementation, not a claim that endpoints or database fields exist.

| Record | Required contract |
| --- | --- |
| Directory funding summary | Funding model, current cycle label/status or reason unavailable, historical fallback clearly labelled, model-specific headline metrics with source/read date; PRAGMA not applicable; never a cross-directory sum |
| Directory identity | Stable ID, unique canonical slug, published name, stored kind, localized kind label/description, official URL, optional logo plus provenance, identity source URL and read date |
| Funding capability | Own-project recipient and administrator roles are independent, evidence-backed associations. A process reference is separate from both: having a process does not prove redistribution to other teams. Explicit none is not null/unresolved. No fake funding model on PRAGMA; recipient-only teams need no process |
| Relationship | Subject ID, typed relation label, related directory ID when available, external fallback URL, source URL and read date; never inherit money, permissions or cycles through it |
| Optional entity reference | Independently curated entity ID/source; link only when a real #364 route exists. No claim state inferred from kind or wallet |
| Cycle | Group ID, slug, native label, configured order, state, **exact start and end dates**, date source/read date, mechanism/threshold, ordered process steps with on-chain/off-chain/DAO-contract/mixed markers, optional mandate, open-cycle stale flag |
| Metric | Value or null, unit, semantic key/label, cycle and coverage scope, evidence status, source(s), read date, optional formula, unknown reason, and refresh outcome |
| Curated attribution | Group/cycle/action association and action→vendor-contract join, with mapping evidence and read date; not asserted as on-chain organisation identity |

### 5.1 Mandatory date gate

Both exact dates are required in **every persisted production cycle entry path**: seeds, migration, import and admin. Validate real dates, start ≤ end and source evidence before publication; reject an incomplete cycle rather than quietly supplying default days. Undated historical findings belong in a research/quarantine record, not a persisted cycle with nullable dates. Their group identity may still be published. A prototype fixture is not a seed authorization.

Only Intersect 2025 has fully resolved dates in the supplied evidence: **1 April–5 May 2025**, with later Budget Info Action evidence governing over archived process wording (S09 §4.5). Intersect 2026 has a known 16 April start but 12 June poll close versus 19 June results needs resolution. Amaru's annual end dates do not establish starts. DAO round months do not establish exact days. AlphaGrowth's 12-month duration, enactment and final milestone maturity do not establish programme dates. Do not promote any of these unresolved cycles into production fixtures. Current research must resolve them before their date-gated UI can become real data.

### 5.2 Sourced figures, not interchangeable money

Reuse S09 §§6.2–6.2a and §17. Evidence vocabulary:

- **VERIFIED:** amount/outcome established from the cited chain evidence, within stated coverage.
- **REPORTED:** published by a group or source; remains reported even with linked wallets.
- **DERIVED:** reproducible formula and inputs shown; never derive recipient payout from an unexplained residual.
- **MATCHED:** a curated/inferred join, not monetary verification or proof of submitter identity.
- **UNKNOWN:** null, readable reason, “Not published” when that is the actual cause. A measured zero is a value, not missing data.

Chain figures lead totals, sorting and download where applicable. Keep discrepant reported values alongside them with each raw quotation, source and date; do not average or silently replace. The accessible explanation says why coverage differs. “Released to programme” must not become “Distributed to recipients”. A returned amount measured only in selected transactions must not claim all-time coverage. Intersect administration of DAO or AlphaGrowth funds does not authorize summing them again across groups.

Fictional examples are permitted only with visible sample labels and canonical fixture identity (section 13); they are not research or production seeds. If the rendered design uses S09's historical figures, copy its exact meaning, scope and **19 November 2026** read date, label them historical, and retain unknown fields. For AlphaGrowth, awards/recipient payouts are not published; for Amaru, do not subtract returned funds and address balances to invent payouts. DAO source disagreement requires the comparison rows. No currentness claim follows from the date this spec was written.

### 5.3 Loading and failure semantics

Identity and financial blocks can fail independently. Keep a valid identity visible when cycle data fails; replace failed figures with “—” and explanation/retry, not stale numeric values. A closed historical snapshot is not stale just because it is old. Open-cycle stale warnings follow S09's explicit state, not a locally invented timer. Source unavailability, unknown data, genuine zero, no process and dates-unconfirmed are separate states in copy and rendering.

## 6. Reuse, tokens and content rules

Current component registration and intentional exceptions are recorded in section 13; the table describes the reuse contract, not an assertion that registered variants remain unbuilt.

| Need | Reuse / extension |
| --- | --- |
| Shell, breadcrumb, footer, focus, notices, search/select, links, skeletons | S03 library components and existing responsive variants |
| Identity card | Reuse identity/provenance portion of S09 `card / group and cycle`; proposed **directory** variant omits cycle controls but retains the cycle label/status, funding model and sourced headline figures/unavailable states; adds typed relation |
| Detail process | S09 group/cycle card, cycle menu, status badge, date line, ordered steps and existing decision-mechanism text; no proposal-widget redesign |
| Financial evidence | S09 summary cards, source-comparison rows and “Where this comes from” disclosure, including partial and failed states |
| Mandate | S07/S14 governance reference card and preference-aware link builder |
| No own process / dates unconfirmed | Proposed informational variants of the shared notice/panel, not new success/error colours |

Use the [canonical token map](assets/tokens.json) and S03 semantic roles (`color.surface-page`, `color.surface-raised`, `color.surface-sunken`, `color.text-primary`, `color.text-secondary`, `color.border-subtle`, `color.border-control`, `color.action-primary` and semantic feedback roles). Map to the actual shared styles during design authoring; do not paste near-equal local colours. `title-xl` for the page name, `title-lg` for major sections, `title-sm` for card names; use the mobile scale below 768 px. Spacing, radius, icon family and typefaces remain S03's. New variants require stable component IDs and theme mappings in the evidence manifest before claiming reuse.

Descriptions wrap naturally. Names and badges are never ellipsized to hide identity or kind. Unknown logos use the shared neutral placeholder, not a guessed brand mark. Copy distinguishes “group”, “project”, “programme” and “administrator”. Proper names remain unchanged across locales; supporting labels and date/number formatting localize. No invented translation approval.

## 7. Required state × viewport × theme × locale coverage

**This is the coverage contract, not an assertion that every Cartesian combination was tested.** Section 13 records delivered board families and actual evidence; runtime checks remain separate. Core families use 375, 768, 1280 and 1536 px in light and dark; shell margins are 16, 32, 40 and 48 px respectively. At 320 px and at 200% zoom test reflow separately. English is the source copy. German, Swahili, Vietnamese, Japanese and Simplified Chinese defaults require 375/1280 light; include Japanese and Chinese mobile dark checks. Translations remain drafts until reviewed. RTL is a stress test, not a claim of a shipped RTL locale.

| Family | States required | Coverage / content |
| --- | --- | --- |
| Directory | Extensible all-role entries (including labelled recipient/combined samples); MBO/DAO/Group selected; combined query; cleared filters | Core widths/themes; default in all six locales; long name/description stress |
| Directory recovery | Loading; no matches with Reset; load failure with Retry; unknown-kind notice | 375/1280 light/dark; localized empty/error copy checks |
| Detail identity | All five groups; entity-linked minimal identity and unlinked full identity; Amaru→PRAGMA and back; missing logo | Core widths/themes for Intersect, Amaru and PRAGMA; DAO/AlphaGrowth at 375/1280 both themes; all five default content contracts checked |
| Funded detail | Valid closed cycle; cycle menu; dates-unconfirmed; unknown cycle; mandate present/absent | Core widths/themes for representative process; mechanisms for all four at 375/1280 both themes |
| Financial evidence | Verified/reported discrepancy, unknown, genuine zero with coverage, loading, partial source error, retry | 375/1280 both themes; historical labels remain visible; source disclosure open/closed |
| Time-sensitive variants | Open with stale warning; not started; ongoing | 375/1280 both themes; explicit design-only sample banner, no fictional live dates |
| No own process | PRAGMA explanatory panel with Amaru link, no finance controls | Core widths/themes; defaults in all six locales |
| Global recovery | Detail load failure, unknown slug/not found | 375/1280 both themes, shared shell |
| Controls | Hover, focus-visible, selected, disabled, menu open/close, disclosure open/close | Component states in both themes; touch and keyboard journeys |

Permission/owner, destructive confirmation and transaction success are **not applicable**: this is a public read-only slice. Loading-to-content and successful retry are applicable transition states. State specimens must render actual UI, not instructions describing a future state. Explicitly fictional financial fixtures remain visibly distinct from researched records.

## 8. Accessibility and executable journeys

Target WCAG 2.2 AA; this section specifies intent, not conformance. One `h1` even during loading/error; directory Results `h2`, identity names `h3`; detail sections/aside cards `h2`, nested cycle sections `h3` only where structurally required. Footer labels are navigation labels, not headings. Render results as a list and metrics as labelled values, not decorative text alone.

Implementation must use ui-sdk components for selects, popups, disclosures, focus, dismissal, keyboard and ARIA, imported from component entries; no new MUI or hand-rolled `role=` widgets. This is an implementation contract, not behaviour supplied by Penpot. Search, kind and funding-role controls have persistent programmatic labels, not placeholders alone. Announce settled result count politely without moving focus on every keystroke. Keep focus on the triggering filter; no forced scroll. Menus/disclosures expose expanded state and support keyboard operation; Escape closes and returns focus. Detail route navigation moves focus to its heading under the existing navigation convention; Back restores useful position. Reset and Retry are genuine controls. Every internal target has an accessible name naming its destination. External-link icons supplement text rather than becoming the sole accessible name.

Use visible focus, S03 target sizes (at least 44×44 px design target), 4.5:1 normal text and 3:1 meaningful control/focus contrast. Never encode kind, state or discrepancy by colour alone. Logos adjacent to a written name are decorative; standalone logos require useful alternative text. Dates use locale-aware display and machine-readable exact values. Long URLs/IDs wrap without horizontal page scrolling. Reduced motion removes shimmer/animated transitions without hiding loading status. DOM order matches reading order when the aside stacks. Test select/search at zoom and touch keyboard; no hover-only source content.

Required prototype journeys, each with recorded start, action, destination, focus/recovery outcome and evidence:

1. Footer → directory → MBO filter → PRAGMA → Amaru → valid budget records (or dates-unconfirmed panel).
2. Search “Amaru” → detail → PRAGMA relationship → Back, preserving the original query.
3. Intersect detail → valid cycle selection → exact group/cycle budget URL → mandate using each supported governance-view preference.
4. DAO/AlphaGrowth detail → source discrepancy/coverage → source link; verify no recipient-payout or application claim is invented.
5. Empty search → Reset; failed directory/metric read → Retry; invalid slug → directory. Keyboard-only and narrow viewport versions.

Static boards can document these targets but do not prove executable interactions. Real keyboard, screen-reader, routing and backend recovery tests remain implementation work.

## 9. Source registry and verification limits

Identity and process sources: [Intersect](https://intersectmbo.org/), [Intersect administration](https://intersectmbo.org/budget-administration-services/), [PRAGMA about](https://pragma.io/about), [Amaru treasury repository](https://github.com/pragma-org/amaru-treasury), [Cardano Builder DAO](https://buildingoncardano.io/), [DAO dashboard](https://cbdao.taptools.io/), [Cardano PRIME](https://alphagrowth.io/cardano-prime/). Cycle-specific authoritative anchors, dates, action IDs and corrected mappings are in S09 §§4.1–4.5 and §§16–17; this directory does not supersede them.

Financial research used [Koios proposal records](https://api.koios.rest/api/v1/proposal_list) and the [Treasury dashboard](https://treasury.sundae.fi/), with manually matched contracts. Their presence here is not an assertion of API suitability, completeness, reliability or licensing; implementation must establish that. Historical research did not establish current active membership or current open applications. Do not add such claims. Research-only older names “PRAGMA (Amaru)”, `building-on-cardano` and `alpha-growth` are not canonical funding identities/slugs.

## 10. Acceptance, handoff and evidence status

**6 December 2026 update ([#537](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/537)):** the seven r2244 boards left uncaptured below were rendered from source r3394 with Penpot's own render page (the exporter's renderer), read-only. All 35 corrected texts read back as repaired, and all 35 lie inside their boxes, so 0 text nodes are outside and nothing was changed. Sixteen other text nodes on those boards have a font line box 1–2 px above their box with no ink there. This completes target-text fit for the 212 corrected nodes (47 boards in the native viewer, 7 in the export renderer); it is not a whole-board or editor font-fidelity pass. See the [r3394 render review](evidence/362/completion/render-review-r3394.json).

**27 November 2026 evening update:** r2244 is the dated copy-repair checkpoint; a later reread shows original r2245, library r35 and working copies at r88/r68/r53/r47 (no new freeze yet). Four widened Japanese link hit areas are verified on working copies only; the original native file is unverified after two renderer crashes. Nine Groups boards (27 views) on this page have scoped P1 export/render reviews, which are not a normal-browser or font-fidelity pass, and ₳ source-font defects were found (13 CJK, 10 Source Sans 3). They are not counted toward the separate 227-page General audit, whose coverage is not yet established. Not every optimized copy is usable: one Firefox control stayed gray after 300 s. See [current scoped evidence](evidence/362/completion/current-scoped-evidence-r2245.json).

**27 November 2026 draft repair update:** Source r2244 and four working copies have exact API readback for 212 localized text updates across 54 boards (30 date-format and 18 semantic catalog entries). Native viewer review of the corrected text: 47 of 54 boards (177 of 212 nodes) pass target-text fit; 7 boards (35 nodes) are not yet captured. This covers the corrections only, not whole-board quality: pre-existing wraps, orphaned arrows and status-badge breaks outside the 212 nodes are open for triage, and editor font fidelity is unverified ([visual review record](evidence/362/completion/native-visual-review-r2244.json)). At that checkpoint the additional 227 general-page audit had no verified passes (superseded by the evening update above); harness-blocked attempts are not confirmed page crashes. Earlier r2239/r2242 evidence below is historical, not a new visual pass. Human language review or explicit owner acceptance remains open. See [current proof manifest](evidence/362/completion/proof-manifest.json).

The design handoff covers the extensible all-role directory, entity-linked and unlinked identity, the four process explanations, no-process/date gates, historical group-only records, recipient attribution, reusable components, translated defaults and recovery/control fixtures. Section 13 is the current coverage and evidence record; sections 11–12 describe earlier revisions, not a current unchecked acceptance list.

| Evidence layer | Current status | Handoff / limits |
| --- | --- | --- |
| Documentation grounding | Fetched release baseline above; historical research retained | No application audit or new funding verification |
| Design structure / reuse | Current source r2244 (212-node copy repair, exact API readback); graph, localization and cache recheck passed at the historical r2242 freeze | [Board inventory](evidence/362/completion/boards.json), [graph audit](evidence/362/completion/graph-audit.json) and [QA index](evidence/362/completion/qa-final-index.json) |
| Rendered visual review | Historical named checks r2215–r2242 (section 13); r2244 native viewer target-text fit 47/54 boards, 177/212 nodes; the remaining 7 boards, 35/35 nodes, inside their boxes in Penpot's export renderer at r3394 | Named subsets, not every board at every revision; the 7 boards were read in the export renderer, not the WASM viewer; [visual review record](evidence/362/completion/native-visual-review-r2244.json), [r3394 render review](evidence/362/completion/render-review-r3394.json) |
| Prototype behavior | Recorded native click and matched-return checks | Optimized review index: [verified optimized design index](evidence/362/completion/optimized-index.json); no browser routing/filter-engine parity claim |
| Translation review | Draft design translations | Human/native-language certification not obtained |
| Production accessibility / implementation parity | Not proved | 320 px, 200% zoom, keyboard, screen reader and real recovery remain implementation tests |

Human review of the draft localized copy remains an open design-acceptance item. Automated key parity and model-assisted inspection do not satisfy that human review. The issue remains open pending that review or an explicit owner decision, plus MR approval.

Later build work must supply directory/relationship data, independent role evidence, date validation on every publication path, canonical award attribution, URL/query state, ui-sdk interactions, reviewed translations and tests. Unresolved cycle dates, live participation destinations and #364 entity-route availability remain data/integration gates, not reasons to invent values. No application code, token source or generated styles change in this handoff.


## 11. First rendered design pass — 26 November 2026

**Historical record — first pass, 26 November 2026.** The completion warning and remaining work below applied to this revision only; section 13 supersedes them for current coverage. This slice was a direction-review draft, not completion of #362.

### Source and observed coverage

- Source file: `567e025f-9099-812e-8008-f346ae1e37b3`; new page `fecf267f-5927-5e07-9ba8-3f2bd9a5c13e`. Created at revisions 2137–2148; visual corrections at 2149–2153.
- **79 boards / 6,783 objects**. English only. Directory, MBO-filtered directory and the five group details at 375, 768, 1280 and 1536 px, light and dark. Loading, could-not-load, empty results, unknown group and unknown cycle at 375/1280, both themes. Three source-design copies provide Home/footer, Off-chain-list and mandate-detail entry/destination boards.
- Default detail boards illustrate the **entity-linked** identity split; they do not assert that an entity record is implemented or claimed. Entity-profile handoffs were intentionally not executable in this draft; group-wallet handoffs are outside #362. The non-entity identity variant is still required.
- Directory cards now carry the approved official logos at revision 2156; see the focused logo validation below. Detail-page logo treatment and fallback/permission variants remain separate open work.
- The directory's historical figures are **not current-cycle claims**. Incomplete cycle dates remain visible; PRAGMA has no invented cycle or funding total. The Intersect example uses the source-resolved 2025 dates.
- Shared Header/Footer instances and source-entry designs retain their library references (173 component instances overall). Body compositions reference library colours/type, but their proposed card/metric variants still need library integration. The footer-only header variation intentionally removes the top-level Proposals selected indicator; formalize this as a shared variant before acceptance.

### Validation record

| Layer / method | Status and scope |
| --- | --- |
| Structural write/read-back | **Pass, limited:** all 6,783 object IDs present; no other page pointer changed during the initial new-page write; local prototype targets resolve. Corrective patch preserved layer order and all untargeted objects. This does not establish full component-reuse compliance |
| Native rendering | **Pass for export only:** six named group boards plus two currency-regression boards rendered through Penpot `render.html`, headless Chromium, at real sizes. The initial group samples had no detected text-height overflow in 344 inspected blocks; this is not a complete clipping/accessibility audit |
| Render critique | **Performed, limited:** directory desktop light, detail mobile dark and currency detail inspected. Found copied SVG paths left at old coordinates and inappropriate selected top navigation. Both were corrected at revision 2153; the eight boards were re-rendered, and the directory header, PRAGMA detail and mobile currency sample were inspected again. Logos/icons and the neutral navigation state now render correctly. New body compositions and wider coverage remain review items; directory logos received the focused revision-2156 review below |
| Prototype execution | **Blocked:** the full-file Penpot viewer crashed on the first footer journey (`Target crashed`). No successful executed journey is claimed. The remaining tests were stopped rather than counted as passes |
| Production keyboard, screen reader, responsive reflow and parity | **Not run / no implementation**. Penpot boards and static geometry are not evidence of production accessibility |

Native render evidence and read-back reports are recorded in [evidence index](evidence/362/index.json). The gallery is intentionally not represented as a completed coverage matrix.

### Remaining at that historical revision

1. Five translated locales with repository translation files and review, including German/Japanese stress layouts.
2. Fifteen-entry density; non-entity identity and no-logo-permission variants; actual source disclosures and detail-page logo placements (directory logos completed below).
3. Open/stale/partial-data, no-cycle/no-proposals, unknown mechanism, genuine zero, not-attributable, focus/hover/disabled and recovery coverage. Existing informative draft panels do not satisfy all these states.
4. Promote body compositions and footer-only header variant into the library; replace the drafted mandate summary with the exact shared reference-card variant rather than treating a reused destination screen as component parity.
5. Complete cycle selector, search/filters and route-gated entity-profile handoffs; execute primary and alternate journeys when the viewer is stable. The prototype copies are on page 26; existing page-12/18 entry boards were not rewired by this pass.
6. Review unresolved financial provenance and exact cycle dates with the data owner; do not substitute award totals for received funds or programme releases for distributions.

### Repeatable authoring / repair notes

Use `get-file` with the file's supported features (including pointer/objects maps, path-data, shape-data-type, components/v2, layout/grid, design-tokens/v1 and variants/v1) for compact revision/pointer checks. Use `get-page` for actual target-page content; a full expanded file read currently exceeds transport limits. Guard writes with the live revision, preserve stable IDs/layer order, and verify read-back and unrelated page pointers.

When relocating copied native paths, translate **both geometry and SVG path content**. Penpot's JSON read can return path content as an SVG string, not only a command array. Moving bounds alone leaves the visible path behind. Clear cached `positionData` on copied text so it is remeasured with the intended fonts. Native rendering is required: a local font-outline preview did not expose the copied-path defect.


### Native review samples

- [Directory — desktop light](evidence/362/logos-r2156/directory-1280-light.png)
- [Directory — mobile dark](evidence/362/logos-r2156/directory-375-dark.png)
- [Intersect — mobile dark](evidence/362/renders/intersect-375-dark.png)
- [PRAGMA — desktop light](evidence/362/renders/pragma-1280-light.png)
- [Repaired governance-action currency — mobile dark](evidence/362/renders/ada-actions-mobile-dark.png)

The screenshots are render evidence, not a claim that their controls are fully implemented. New group source links, secondary identity variants, localization, component integration and the viewer test remain explicit open items above.


### Directory card logos — focused revision 2156 (26 November 2026)

Darlington requested logos on the group cards. The change covers **56 cards on 16 boards**: directory default and MBO-filter states, each at 375/768/1280/1536 px in light and dark. The five identities remain AlphaGrowth, Amaru, Cardano Builder DAO, Intersect and PRAGMA; this does not expand the directory to recipient teams or change its financial semantics.

- Reused the native official AlphaGrowth/Amaru paths and Intersect/DAO media from page 18, following [S09 §4.4](09-budget-proposals.md#44-logos). PRAGMA uses the exact path from its [official favicon](https://pragma.io/favicon.svg), fetched 26 November 2026, unchanged except proportional sizing and positioning. Existing logo permissions apply; no invented marks or recolouring.
- Preserve 40 px tile height and the approved fixed dark plates. Intersect and Amaru use their official light/dark versions. DAO uses its icon at 375 and complete lockup from 768. Names and kind labels remain visible beside the logos, separated by 12 px. Card bounds, financial copy, navigation destinations and existing type styles are unchanged.
- Structural **pass, limited**: guarded live baseline 2155 → 2156; 240 logo/tile objects added and 112 name/kind text objects repositioned. All unrelated objects and page pointers unchanged; existing layer order retained. [Card/board manifest](evidence/362/logos-r2156/manifest.json), [read-back verification](evidence/362/logos-r2156/verification.json).
- Native render/visual review **pass for this focused sample only**: directory 375 light/dark and 1280 light/dark; MBO-filter 768 light and 1536 dark. Inspected name fit, tile separation, whole-mark proportions, media visibility and theme treatment. The 375 DAO name fits without truncation. No new overlap found in inspected logo headers; not a full accessibility or entire-state-matrix pass.
- Render-adapter corrections: authorise both `/api/` and `/assets/` requests (otherwise protected bitmap assets misleadingly return 404). Await fonts and allow the native SVG image paint to settle; early captures can show blank tiles despite successful media responses. Final rechecks include visible DAO mobile-light and Intersect wide-dark marks.
- Method: use compact supported-feature `get-file` plus target `get-page`; guard revision before writing. Translate SVG path content along with geometry. Clear copied text `positionData`. JSON `mod-obj` does not coerce raw point/rect maps into native geometry; replace the same object with `add-obj` at its original parent index instead, then assert all prior layer order and unrelated objects are unchanged. Do not delete/recreate boards.
- Durable source: Files `f2806675c368448eabae8263382fd82a`; final six native renders: Files `190f777ba6904e4986bdbf4f6edbc3a2`. Earlier render captures were diagnostic, not final evidence. The optional impeccable-design companion was unavailable; lido-design shaping and native-render critique were used.
- Prototype journeys were **not rerun**; the previously recorded viewer crash remains unresolved. Localization, missing states, body-component integration, detail logo/fallback treatment remain open. Recipient-team scope is expanded in section 12; coverage beyond that section remains open. No application code, new tickets, merge or issue closure is included.

Final samples: [375 light](evidence/362/logos-r2156/directory-375-light.png) · [375 dark](evidence/362/logos-r2156/directory-375-dark.png) · [1280 light](evidence/362/logos-r2156/directory-1280-light.png) · [1280 dark](evidence/362/logos-r2156/directory-1280-dark.png) · [MBO 768 light](evidence/362/logos-r2156/directory-mbo-768-light.png) · [MBO 1536 dark](evidence/362/logos-r2156/directory-mbo-1536-dark.png).


## 12. Approved recipient expansion — 26 November 2026, revision 2160

**Historical r2160 evidence.** Role/attribution contracts below remain applicable; counts, incomplete coverage and acceptance warnings describe that pass only. See section 13 for the current source and verification status.

Darlington asked whether ordinary teams receiving funding for themselves are covered, including TxPipe and combinations of direct treasury, Intersect budget process, Builder DAO and later Project Catalyst. He approved adding recipient / administrator / both. This section supersedes the earlier administrator-only scope; it does **not** claim any integration or real TxPipe award is implemented or verified.

### 12.1 Role and identity contract

- **Recipient:** receives an award for its own project or services. Show proposal/project, awarded amount, payments actually received, delivery status, evidence status and last checked date. A recipient does not need to solicit applications, redistribute money, own a cycle or have a mandate. Do not show those irrelevant sections as zero, broken or empty.
- **Administrator:** administers a programme or awards for other recipients. Show its process, cycles, mandate and decision mechanism only when evidenced; preserve S09’s model-specific financial semantics.
- **Both:** one group identity, two explicit sections — **Received for own work** and **Administered for others**. Separate measures; never one combined headline “funding” total. Recipient awards must not inherit permissions or biography from an administrator relationship.
- Role is contextual and evidence-backed, not derived from MBO/DAO/Group kind, a wallet, a process reference or a grant-sized transaction. Unknown role remains “Role unverified”; known no-process/no-funding state remains separate. In particular, the Amaru example is not automatically labelled a redistributor merely because a committee administers its own project funds. Its exact recipient/administrator role mapping still needs evidence review.
- Entity-linked identity remains only name, kind, role context and an entity-profile handoff, not a second biography/logo/official-links panel. #364 supplies the real entity route. No claim or wallet CTA is introduced. TxPipe uses a name fallback, not an invented or unapproved logo.

### 12.2 Separate attribution dimensions; one canonical award

| Dimension | Meaning / example | Must not mean |
| --- | --- | --- |
| Origin | Ultimate fund pool, e.g. Cardano treasury | Approval channel or a second award |
| Approval process | Direct governance action, Intersect budget process, Builder DAO process; future Catalyst | The recipient’s identity or proof of payment |
| Administrator | The party administering the award; can be Not applicable for a direct path | Automatic ownership of the recipient’s award amount |
| Recipient | Party receiving funds for its own project | Every upstream intermediary |
| Award | Canonical award ID, proposal/project ID, decision source, amount/currency, purpose | A new record for every source mentioning the same award |
| Payment | Canonical chain transaction/output or source payment ID; amount, date, beneficiary and allocation | An approval decision or delivery milestone |

An award links independently to origin, approval process, administrator, recipient, proposal and upstream allocation. The same award may appear in several views; aggregate **once by canonical award ID**. De-duplicate payments by transaction + output/asset (or namespaced provider payment ID), not amount/date/name similarity. Never add a treasury-to-administrator allocation and the downstream recipient award as if both were recipient income. Reconcile returned funds/refunds separately, with a dated gross/net definition.

A project funded through several genuinely independent grants has separate award records, grouped by project but not collapsed into one award. Split-funded awards use explicit allocation shares whose amounts sum to that award; never repeat the full award for each origin. Partial payments accumulate under the award, not as additional awards. Overlapping provider records need canonical matching evidence. Unresolved joins or possible duplicates are flagged, excluded from totals and explained; do not silently guess. Identity matching is curated provenance, not on-chain proof of organisation identity.

Approved amount, paid amount and delivery status are different facts with different sources. A funding summary says what measure, currency, date range and coverage it includes. Do not add currencies or convert without a disclosed dated rate. Missing amounts produce **Not verified / Not published / Unavailable**, never zero. A verified zero is shown as **0 ada** with evidence. “No funding found” requires a known complete searched scope; incomplete coverage says **No verified award records loaded**. Reported delivery is labelled reported, not independently verified. Failed fetch, stale source, disputed mapping and unsupported integration are distinct states with recovery/last-checked information.

### 12.3 Directory, filters and content rules

Current directory lead: **Explore teams that receive funding and groups that administer it.** Keep the footer-only entry and existing official logos. Administrator cards retain their contextual process metrics; recipient cards show **Own-project funding**, awarded/received measures and unavailable reasons, not an irrelevant cycle or redistribution figure. Both-role cards must show two separately labelled measure groups, or a concise role summary leading to the detail, never a summed KPI. Existing five identities are preserved; TxPipe is explicitly a **design sample**.

Proposed query extensions: `role=recipient|administrator|both`, `origin=<canonical-id>`, `approval=<process-id>`. These are design requirements, not implemented routes. Recipient selects groups with a recipient association (including both); administrator likewise; both requires both. Unknown role is included in All roles, not silently counted in a positive role filter. Kind, role, origin, approval and search combine with AND; chips/reset/back/locale preserve the same URL state. Unknown values are dropped with a correction notice, not silently treated as valid. Counts use distinct groups after matching records, not awards or funding paths. Origin and approval filters operate on the same matching award, not unrelated awards held by the same group. Label any incomplete matching coverage.

For own-project history, allow approval route and delivery-status refinements. Display the proposal title/link, award amount, received amount, delivery state and a compact attribution disclosure; use stacked fields at 375 and aligned columns/cards at wider sizes. A disclosure expands the four attribution dimensions and their evidence links without changing the canonical award. Read-only evidence links use the shared external-link pattern. No DRep poll or new decision widget is added to recipient history.

Project Catalyst is explicitly **future support**, not an enabled integration, selectable live option or a verified TxPipe funding channel. Direct treasury / Intersect / Builder DAO are supported modelling paths in this design contract, not a statement that production adapters already exist. Direct funding may have no administrator; “Not applicable” is different from “Not verified”.

Keyboard contract: labelled selects, real buttons for disclosure/reset, links for destinations, visible focus, logical DOM order, result-count announcement without focus theft, and 44 px primary targets. Roles and verification states use words, not colour alone. Reduced motion and responsive reflow remain implementation checks. Native Penpot links demonstrate intended destinations only; they do not implement a real select, filter engine or keyboard interaction.

### 12.4 Actual source and sample coverage

**20 added boards**, five families × 375/1280 × light/dark, on the existing page 26:

1. Expanded all-role directory: the five original cards/logos plus a clearly unverified TxPipe recipient example.
2. Recipient-selected filter: representative TxPipe result, labelled **not a full inventory**. It is not a claim that no other recipient matches.
3. TxPipe recipient-only: linked-entity identity, own-project measures, unknown coverage/history, and explicitly unverified example proposal fields. No redistribution/process sections.
4. Fictional **Example Cooperative** combined-role detail: own-project awarded/paid and administered/distributed amounts separated. All figures and names are invented, visibly marked fictional.
5. Fictional award-attribution detail: origin → approval → administrator → recipient, canonical IDs, split/mixed funding and duplicate explanations.

At r2160, directory flows started at the expanded 375/1280 boards. Prior directory and MBO-only boards are named **Historical r2156**; their 768/1536 content is not represented as an expanded-role design. Existing links to the four current directory sizes/themes are updated without moving old objects. Existing original layer order, geometry and official logos are preserved. The selected-filter link, clear-filters link, TxPipe card and fictional award-attribution button have local native targets; general selectors, entity links and programme handoffs remain specified/not executable.

[Historical r2160 boards and IDs](evidence/362/recipients-r2160/boards.json) · [Structural verification](evidence/362/recipients-r2160/verification.json) · [Text bounds](evidence/362/recipients-r2160/text-bounds.json) · [Evidence manifest](evidence/362/recipients-r2160/index.json).

**Primary-source check:** [TxPipe’s own site](https://txpipe.io/) answered HTTP 200 on 26 November 2026; used only to establish the example identity. No TxPipe award amount, payment, delivery claim or funding-channel association was verified. The boards say so. Do not convert these sample rows into production seeds. The combined-role and attribution values (100,000 awarded / 60,000 paid; 500,000 programme allocation / 200,000 distributed) are invented explanatory fixtures, not TxPipe or another real team’s finances. Existing five-card historical figures retain their earlier S09 provenance and limitations.

### 12.5 Historical validation, critique and then-remaining gaps

| Layer | Actual result |
| --- | --- |
| Structural | **Pass, limited.** Final revision 2160; 8,824 page objects / 99 boards. All 7,024 original objects retained; original geometry/logo payloads unchanged except declared board names and navigation metadata. Root layer order preserved. No unresolved local navigate target. Final guarded transition preserved the other 26 page pointers. |
| Native render | **Pass for export only.** All 20 new boards rendered with Penpot `render.html?route=objects` in headless Chromium at native sizes, with authenticated API/assets, settled fonts and bitmap paint. 1,054 text blocks checked for rendered width/height overflow; none detected. This is not collision detection or an accessibility audit. |
| Visual critique | **Performed, limited.** Reviewed recipient mobile light; combined/attribution mobile dark; directory mobile dark/desktop light; combined desktop dark; selected-filter mobile dark. First mobile pass used a missing desktop heading-size template and fell back to body type: corrected to existing 28/20 px mobile tokens and re-rendered. Preserved logo tiles are visible. Amaru’s role was corrected from an inferred administrator label to Role unverified. Screens retain the existing inherited footer treatment; wider layout polish/component promotion remains open. |
| Prototype | **Not run on this expansion.** Prior full-file viewer crash remains unresolved. Native targets resolve structurally; no executed filter, keyboard, entity or programme journey pass is claimed. |
| Production accessibility / parity | **Not run / not applicable yet.** No application code changed. |

Shared header/footer instances and source typography/colour references are reused. New body compositions remain proposed variants, not promoted library components. At r2160 the remaining work from section 11 was: expanded 768/1536 layouts, translated locales/stress text, full state matrix (loading/error/stale/disputed/verified-zero), fifteen-entry density, all select/disclosure/focus states, non-entity identity, confirmed role/source mappings, library promotion and executable journeys. That pass alone was not ready for issue closure or build tickets; section 13 records subsequent work.

### 12.6 Reusable adapter notes

Read compact file metadata using supported pointer/objects/path/shape features, then target `get-page` with **page-id** (plain `id` silently selects the first page). Guard each write against live revision/version and preserve original IDs/order. JSON `mod-obj` does not coerce nested interaction enum values either; use `add-obj` replacement at the original parent index for changed interaction arrays, as for geometry. Names-only `mod-obj` is safe. Update flows with `set-flow`. Translate SVG path content as well as geometry; clear copied text positionData. Select the actual mobile 28/20 px typography styles rather than falling back when a desktop 36/22 style is absent. Native rendering requires `route=objects`, file-id/page-id/object-id and authorization for both API and asset requests. Measure rendered paragraph bounds against foreignObject bounds, then inspect images: a bounds pass cannot establish visual hierarchy or working interaction.

Full native source and reusable authoring/render adapters are saved to Files; artifact identifiers are in the evidence manifest. No new app, merge, issue closure or implementation ticket was created.

## 13. Completion coverage and evidence — 26 November 2026

**27 November 2026 evening update:** r2244 is the dated copy-repair checkpoint; a later reread shows original r2245, library r35 and working copies at r88/r68/r53/r47 (no new freeze yet). Four widened Japanese link hit areas are verified on working copies only; the original native file is unverified after two renderer crashes. Nine Groups boards (27 views) on this page have scoped P1 export/render reviews, which are not a normal-browser or font-fidelity pass, and ₳ source-font defects were found (13 CJK, 10 Source Sans 3). They are not counted toward the separate 227-page General audit, whose coverage is not yet established. Not every optimized copy is usable: one Firefox control stayed gray after 300 s. See [current scoped evidence](evidence/362/completion/current-scoped-evidence-r2245.json).

**27 November 2026 draft repair update:** Source r2244 and four working copies have exact API readback for 212 localized text updates across 54 boards (30 date-format and 18 semantic catalog entries). Native viewer review of the corrected text: 47 of 54 boards (177 of 212 nodes) pass target-text fit; 7 boards (35 nodes) are not yet captured. This covers the corrections only, not whole-board quality: pre-existing wraps, orphaned arrows and status-badge breaks outside the 212 nodes are open for triage, and editor font fidelity is unverified ([visual review record](evidence/362/completion/native-visual-review-r2244.json)). At that checkpoint the additional 227 general-page audit had no verified passes (superseded by the evening update above); harness-blocked attempts are not confirmed page crashes. Earlier r2239/r2242 evidence below is historical, not a new visual pass. Human language review or explicit owner acceptance remains open. See [current proof manifest](evidence/362/completion/proof-manifest.json).

### 13.1 Decision and frozen source

**Darlington, 26 November 2026: “keep the merged approach.”** Preserve entity-profile handoffs, gated on a real #364 route; no group-wallet claim or invented entity URL. Entity-linked details do not duplicate the entity biography. Roles, awards, payments, delivery, origin, approval route and administrator remain separate. Amaru's funding role stays unverified; PRAGMA has no own process and does not inherit Amaru funds. TxPipe is a representative identity with unverified funding examples, not verified funding evidence. Catalyst remains future-only.

Native source: file `567e025f-9099-812e-8008-f346ae1e37b3`, page `fecf267f-5927-5e07-9ba8-3f2bd9a5c13e`, current source **r2244** (the r2242 freeze plus the 212-node copy repair), **428 root boards / 50,566 objects**. Older sections retain revision-specific counts, not competing current totals. Optimized viewing copies preserve context for review; they are not a replacement canonical source: [verified optimized design index](evidence/362/completion/optimized-index.json).

### 13.2 Delivered design coverage

- Expanded all-role layouts at **768 and 1536 px**, alongside 375/1280 variants.
- **120 localized defaults:** ten families × 375/1280, Japanese/Swahili/Simplified Chinese/German/Vietnamese light plus Japanese dark. **Eight other-locale dark control specimens** supplement them; this is not a full translated state/viewport matrix. The [design catalog](evidence/362/completion/design-catalogs.json) contains **304 keys per locale**, extracted from the final native copies, with no missing keys or conflicting translations. [Numeric checks](evidence/362/completion/numeric-localization.json) preserve all 74 checked DE/VI amount values while localizing separators; authored proposal titles remain as written. These are design-copy catalogs, not installed application messages. The [proposed runtime-key projection](evidence/362/completion/runtime-key-projection.json) maps each source string to a deterministic `groups.copy.*` key and the six intended `frontend/messages/<locale>.json` files; those application files are unchanged. Implementation must review semantic key naming, pluralization/interpolation and consumers before installing the projection. Human/native-language signoff is not claimed. **Chinese 375 dark now has one full default directory visual plus the earlier control specimen; it is not a full dark detail-family matrix. Japanese supplies all ten dark default families.**
- **80 actual product-state fixtures**, **48 density/kind-menu/filter specimens**, and **20 wide recovery specimens**. State instructions were replaced with actual UI, including distinct unavailable, partial, disputed and verified-zero presentations.
- **32 historical group-only record handoffs** omit `cycle` when dates are unresolved and provide caller-preserving Back. Current cycle remains unavailable; historical cards retain their own source and 19 November read labels. No invalid cycle becomes selectable.
- **32 administrator defaults** use the canonical S09 mandate and four-summary instances, with **64 registered masters**; **32 recipient/role/attribution masters** cover the additional compositions. Fourteen cross-size mandate references are intentional, with context handled in optimized copies, not undisclosed broken-link exceptions.
- Shared **Header None** instances reuse existing no-active-navigation variants: no duplicate header assets are introduced. All legacy group-wallet copy is removed.

The fictional combined-role and attribution views refer to the same **`DEMO-AWARD-01`**. Source fixtures explicitly distinguish **DEMO-ZERO — complete programme ledger: 500,000 ada received / 0 distributed / 0 returned** from the separate DEMO-PROPOSAL return whose attribution is **not attributable**. These are visibly fictional fixtures, not TxPipe finances, inferred recipient income or permission to seed production. Hide source returns to its caller state.

### 13.3 Tested evidence and remaining limits

| Revision / layer | Recorded result | What it does not establish |
| --- | --- | --- |
| r2215 | 112 English visual checks plus 100 retained state/recovery checks; 45 clicks passed | Every later revision, every locale or production behaviour |
| r2225 | 80 handoff exports; 16 matched round trips passed | Browser history, backend recovery or keyboard parity |
| r2226 | 37 final-delta exports; 11 clicks passed | Final r2239 graph/header/number-format correctness |
| r2239 | 140 final-delta full-height exports and 15 native interactions passed; all board/master/style hashes resolved. A further 116 header-reference exports passed automated bounds/assets but exposed cached navigation-font fallback on 26 boards | Those 116 exports exposed the cache defect; r2240 supersedes the affected headers and does not retrospectively relabel the failing images as passes |
| r2240 | 170 stale header text caches cleared on 34 boards; 35 native rerenders passed, including one new full Chinese 375 dark directory. Existing content/geometry/styles and library data preserved | One Chinese directory visual is not all Chinese dark families; no new runtime localization claim |
| r2241–2242 | Remaining body/footer text caches cleared; 71 affected native exports, followed by three measured-bound retakes, have no remaining overflow or asset failures. Source Sans 3 body/footer parity reviewed | No content, font, style or library changes; only cache invalidation and two tablet paragraph/Home reference bounds repairs |

Machine-readable [completion evidence](evidence/362/completion/README.md) records exact source revisions, hashes, native exports, review scopes and known limits. The original source remains frozen; derived-copy cache/reference adaptations are separately identified. No aggregate count substitutes for named tested boards and outcomes. Native prototype clicks demonstrate designed destinations only; ui-sdk implementation, working query/filter logic, 320 px reflow, 200% zoom, keyboard/screen-reader operation and accessibility conformance remain unproved. A read-only cached-SVG export diagnostic, separate from the default WASM viewer/editor, identified a Penpot font serialization defect: Source Sans 3 and Source Serif 4 can lose their CSS family declarations and fall back to Times New Roman after automatic text caching. An ephemeral DOM quoting correction restored all 80 tested fallbacks without source writes. The source-cache corrections prove intended fresh rendering, not a permanent runtime fix. Record default-renderer browser pixels separately from this SVG export-path limitation; the SVG result is not evidence that default WASM viewing failed. Do not silently substitute another typeface. No application implementation, merge or issue closure is asserted by this document.

### 13.4 Optimized native browser handoff — 27 November 2026 UTC

The [verified index](evidence/362/completion/optimized-index.json) covers 60 derived native files and 321 pages: 51 general/Home files (278 pages; 634,221 non-root shapes), 8 Groups files (9 pages; 52,686 shapes), and the 34-page shared library (5,768 shapes; 348 component records). The 692,675 derived shapes include 2,121 explicitly duplicated mandate-reference shapes. This is a structural inventory, not a claim that every shape or page received a separate browser review.

The [final Groups browser review](evidence/362/completion/optimized-native-review.json) records the changed geometry, headers, Chinese visual-only page and cold primary-view retests. Ordinary viewer/editor responses were unmodified; no scoped response pruning, configuration shim, DOM font correction or previous/next workaround was used for those results. The source export adapters and cached-SVG diagnostic remain separate.

General verification covers representative native View/Edit entries for every general file and Home; library checks cover all 34 native pages. Groups includes eight primary entries, named navigation journeys and final affected-frame checks. Fonts and glyphs must settle before accepting the image: early blank/fallback captures remain failed evidence. Final heavy-view checks took up to about 100 seconds, with an earlier Home editor capture taking 113 seconds. These copies improve access but are not uniformly fast.

Both original design files remain available. Optimized copies are not automatically synchronized with the original; use this index rather than the heavy original file for review. Cookie/SSO login, WebSocket collaboration, production accessibility and runtime localization remain unverified. Human review of the draft translations remains open.
