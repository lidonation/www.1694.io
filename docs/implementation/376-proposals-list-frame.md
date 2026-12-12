# Proposal list frame (#376)

Started 2026-12-02T18:16:54Z. Base/target: release/2.0.0.

## Locked requirements

- R1: Breadcrumb Home / Proposals (plain) / Off chain, one h1, introduction,
  group card, stable named mandate/summary/figures/toolbar/count/cards/pager slots.
- R2: Data-driven group name h2, kind badge, official unmodified theme/responsive
  logos with empty alt and persistent text fallback, description and optional
  related organisation link; optional participation is the only primary button.
- R3: Group/Cycle menus inside the card at all widths; newest-first cycles with
  state; selected state explanation, real dates, sources and read date.
- R4: URL-only list state. Corrections use replace with notices; explicit group
  and cycle when dated; group changes remove group-specific filters and reset
  cycle/page while preserving shared state; cycle changes reset page only.
- R5: Anonymous server-rendered identity and useful list snapshot, distinct
  normalized group/cycle canonical, filtered variants noindex; no invented dates.
- R6: English messages, UI SDK/token primitives, keyboard/focus/axe and browser
  navigation/reload/shared-address coverage at responsive sizes in both themes.

## Sources and decisions

Ticket #376 and comments; linked #245, #369–#370, #374, #377–#382, #389–#390,
#252/#254, shell #256/#258/#259, link #324, drawing #367. Root AGENTS/CLAUDE,
CONTRIBUTING/README, frontend README; spec09 sections3–6/13/15/18, spec07;
current #369/#370/#374 implementation and shared UI/metadata/public-fetch patterns.
The .claude constitution/spec locations are absent. No applicable adjacent guide
was found in this isolated clone. Existing token design governs, not a new theme.

Question window: use ticket target and boundaries; implement full ticket unless
otherwise directed. No later toolbar/card redesign, translations, shell rewrite,
backend data fabrication, merge, deployment or remote CI monitoring.

No local storage is used by the current list. Remove obsolete proposal control
storage paths without redesigning unused legacy controls. Groups without a dated
cycle remain usable and clearly say no dated cycle; canonicals carry no invented
cycle slug. Backend is authoritative for correction/default selection.

GitNexus ProposalsPage upstream result UNKNOWN (zero callers; legacy path).
Direct imports and list tests are used to supplement the graph, not claim safety.

## Implementation decisions and review

The existing #370 list is retained. The group card owns Group/Cycle at every
width; its controls use SelectButton (UI SDK). Cycle order uses authored position,
not slug/date parsing. Sources use a bounded, labelled UI SDK popover rather than
expanding the registry's 19–20 provenance links into the main reading flow.
Editorial handoffs validate HTTP(S), reject credentials and reuse the shared
external-link/button rendering; local organisation links stay on-site.

The supported ordinary sorts survive a group change. Poll-only sorts do not:
the existing cycle API explicitly rejects them outside DRep-poll groups (400).
They are removed with a visible notice. No requirement is silently treated as a
reason to send a rejected request. Backend data remains authoritative.

The official files remain unmodified. Images retain intrinsic dimensions with
maximum bounds (never upscaled); theme-specific files and the existing record's
plate treatment govern the tiles; text remains visible when an image fails.
The legacy unused filter/sort/chip persistence paths were removed too, without
redesigning those MUI controls. Current list state never reads or writes them.

Anonymous server reads use getPublicJson (five-second bound, no credentials,
redirects or shared response cache) and allowlisted Zod schemas. React request
memoization shares metadata/page reads. Client queries receive only public seeds.
Failed seeds remain unavailable and are noindex, never successful empty lists.
Approved group/cycle archives are self-canonical/indexable, meaningful filtered
variants retain state and are noindex; tracking is excluded. No dated cycle means
no fabricated cycle slug and noindex. Next's normal streaming metadata is retained;
the crawler test uses an HTML-limited bot to verify blocking head metadata.

Design baseline: live Penpot get-page inspection of board
d48f70c8-bb87-581a-bd94-ddb210489e47 on page18, read2December2026, 605 shapes.
Card x40/y298/w1200/h358 at1280; paragraph/participation row, rule, selectors,
state explanation, dates and source/read line. Spec09 supersedes its older copy;
actual catalogue descriptions/date semantics are rendered, not transcribed from
mock data. Full-page exact parity is not claimed: later regions remain owned by
#377–#381 and current #370 rows/controls are retained. Empty named slots hide
without consuming space and appear in the required order when populated.

GitNexus attempted ProposalsPage, proposalListMetadata, ProposalDownloadButton,
ProposalFilter, ProposalSort and ProposalsFilterChips. Download LOW (one direct
legacy list caller); others UNKNOWN/not indexed. detect_changes cannot inspect
this isolated checkout from its connector host. Direct full diff/import review
supplements these results. No graph-based safety claim.

Whole-diff review fixed duplicate-parameter seed matching (server/client both use
last-value semantics), always-present cards/pager slots, empty-slot spacing,
network-relative internal editorial paths, nested conditional rendering and the
changelog placement. Retained regression tests cover the security and URL cases.
No critical blocker remained in the implementation code at review close.

## Final local verification

Node26.13.1, pnpm12.21.0; frozen locks, no dependency change.
Frontend full suite: 3073 pass /321files. Backend full unit/SQL:1419 pass /145files.
Queue full unit/SQL:281 pass /29files. All13discovered SQL URL gates enabled on
disposable PostgreSQL17. Final parallel package run used4/2/2workers (8total).
Its outer300second shell timed out as the final frontend process completed;
the retained runner log reports321/3073passed, and no test process remains.
An intermediate reused queue database contained sync_state from whole-app
bootstrap; a fresh separate queue database passed the entire unchanged suite.
No test, assertion, skip or rule was weakened to obtain green.

Frontend format/lint/app and Cypress typechecks/production build pass. Backend
and queue format checks/lint/types/build pass. Existing lint warnings remain;
new img warnings reflect intentionally unmodified official assets with intrinsic
sizing. Backend source e2e103pass /9files with isolated PostgreSQL/Redis and
synthetic public config; initial missing PDF_BASE_URL and missing SQL URL runs
are superseded by the complete configured pass. Queue whole-app e2e2pass.

Production Chrome for Testing158, Cypress no retries:21/21pass (14new frame
journeys and7existing list journeys). Raw crawler metadata/anonymous rows,
unknown/default normalization, URL search/filter/sort transitions, cycle/group
selection, reload/copied address/Back, legacy-storage noninterference, all four
identities, optional handoffs, keyboard focus return and axe including contrast.
Frame renders at375/768/1280/1536px in light/dark; other groups verified at the
browser's default width and in component tests. This is not a full32cell visual
parity claim or native screen-reader/real-wallet approval. #390 retains Preview
acceptance; #389 retains translations. Screenshots and exact logs are retained
in the checked handoff/evidence artifact.

Inline /lido-pr: OCR1.13.13 delegation preview/rules,24changed files, all reviewed
including four OCR-excluded test files; no skipped source file. Six implementation
review corrections are documented above. Zero outstanding critical/minor/reuse
findings on final diff. Remote CI not checked; no trigger/watch/merge/deployment.

Manual jobs remain untouched: app-preview and production (authorized release
operations), weblate_screenshots (unrelated optional manual/allow_failure job).
No new migration, environment variable, secret or release operation is introduced.

Visual inspection caught a test-only theme reset during rerender. The retained
browser test now seeds the actual1694.preferences theme and asserts it before
capture; all21journeys pass again, including real dark contrast and white logo.
Desktop light and phone dark crops were inspected. Native issue/MR association
is verified in both directions for project13 issue376 (global4044) and MR796,
with the exact feature/target branches; closes_issues returned empty. No separate
issue-created branch or closing Development workflow was used.

## History regression follow-up — 3 December 2026

Started 2026-12-03T09:17:49Z, from release/2.0.0 (f29e560).
The latest issue comment reproduces Group selection replacing the current entry.
The shared URL hook introduced for the toolbar sent every edit through replace;
the old browser test navigated with explicit visits before testing Back, masking
that regression.

Follow-up requirements:
- H1: deliberate Group/Cycle edits push history; Back and Forward restore both.
- H2: initial/default and invalid-URL normalization remain replacements.
- H3: reload and shared addresses preserve the selected scope; discovery edits
  retain replace/no-op behavior and the optimistic pending-navigation queue.

The hook chooses push only when the effective group or cycle actually changes.
Normalization stays in the page effect, unchanged. No API/type/dependency or
visual contract changes. Tests cover hook writes, pending acknowledgements,
page control wiring, actual menu Back/Forward, reload, sharing, and normalization.
Test selectors now scope proposal-card assertions to their named region rather
than also counting newer cycle-summary articles/headings. The metadata-cache
assertion distinguishes detail reads from the newer summary request. The browser
fixture explicitly stubs an unavailable summary without disabling unstubbed-call
protection. Existing filter-storage assertions remain.

GitNexus impact(useProposalUrl) returned UNKNOWN/not found; detect_changes cannot
access the isolated checkout. Direct import search finds one production caller,
the proposals list content component. Manual whole-diff review supplements the
unavailable graph; no graph-based safety claim.
