# Pulse localization (#552)

Target: `release/2.0.0`.

## Locked requirements

- R1: The six catalogs contain the same nonempty Pulse keys, including filters,
  small delegations and epoch figures. Start with spec 12's prototype TR/PT drafts;
  glossary targets and established shared translations override the prototype.
- R2: Counts use ICU plural rules. Render 0, 1, 2 and 26 in each locale, including
  events, waiting events, small delegations, DReps and epoch gaps.
- R3: Repeated vote, note and voter links have translated contextual accessible
  names. Original titles, names, IDs and amounts are not translated.
- R4: Real-browser checks cover all six locales at 375 and 1280 pixels: header,
  filters, live bar, epoch figures, loaded/error/stale states and Latin/CJK fonts.
- R5: Prepare community review through the existing Weblate process. Record
  reviewer names and dates only after actual native-speaker approval. Japanese
  and German screen-reader acceptance requires a person, not an automated scan.

## Provenance and decisions

Read #552 and all comments, #273/#451 linked issues and their comments,
#549/#550/#555 dependencies, #483's review precedent, spec 12 including TR/PT,
AGENTS.md, CLAUDE.md, CONTRIBUTING.md, README files, stack decisions,
localization/translating guides, message guards, glossary CSVs and CI.
The `.claude/docs` constitution/spec paths mentioned in CLAUDE.md do not exist;
current `docs/specs` and the ticket govern. No parent/epic/attachments were supplied.
Bounded hidden/ignored-file discovery found no additional project instruction.
GitNexus change detection rejected this isolated scratch clone as not its registered
worktree. No graph-based safety claim is made; review uses the actual local diff.
The shared note-link change affects Timeline, Home and Pulse rendering only;
profiles without an explicit author, and DReps without a name, retain the
title-only label.
The existing catalog-test exception for Pulse must be removed, not expanded.
Keep analytics' independent translation exception. Reuse shared Timeline,
governance-reference and external-link translations rather than duplicate them.
The remote code index could not resolve the catalog exception; direct source and
reference inspection is used for that test-only change.

## Community review record

Follow [Translating 1694.io](../translating.md) and spec 03 section 11.5.
After merge, drafts reach the Interface component in Weblate. A Lido Nation
human coordinates reviewers; no external invitations or messages are sent here.
Reviewers correct/approve Pulse and its shared link/count terms in their language;
Weblate corrections return through a merge request. Record identities and actual
approval dates here when approval happens, never substitute a draft-generation date.

| Language | Reviewer | Approval date | Status |
| --- | --- | --- | --- |
| German | Not assigned | — | Native review pending |
| Japanese | Not assigned | — | Native review pending |
| Swahili | Not assigned | — | Native review pending |
| Simplified Chinese | Not assigned | — | Native review pending |
| Vietnamese | Not assigned | — | Native review pending |

Review focus: glossary terms over prototype wording (notably Swahili Enzi,
explicit abstention versus not voting), count agreement (Swahili `showGroup`
has identical one/other branches, “wote #”, which reads “all 1” for a single
delegation), whole-sentence word order, contextual vote links, and the long German labels at 375 pixels.
Human screen-reader acceptance in Japanese/German and Safari acceptance remain
pending; browser accessible-name assertions are not a spoken-output test.

## Delivery boundary

The new note link message takes `{title}` and `{author}` as a whole sentence.
Group expansion labels also use ICU plurals rather than a fixed plural noun.
German Live is translated as “In Echtzeit” because the catalog debt guard does
not allow new English exceptions. No baseline is expanded.

Pulse-local Latin-first font stacks preserve Source Sans/Serif for Latin words
and numbers while retaining the matching Noto CJK fallback for Japanese/Chinese.
Mixed-font sizing restates `font-size-adjust: from-font` so it resolves against
the Latin-first primary font; the 1.7 CJK line-height is inherited from the
global `body:lang(ja|zh)` rule in every browser. Other pages' font stacks are
unchanged.

Browser groups are activated through native CDP Enter events: Cypress's
synthetic pointer/keyboard events intermittently failed to open the existing
ui-sdk disclosure, while native Enter works. No application event handler was
changed to accommodate tests. Each locale's test still asserts that the
closed control opens, loads members and exposes a translated voter link.

Manual release jobs: `app-preview`, `production`, and optional allow-failure
`weblate_screenshots`. None is triggered here. There are no new environment
variables, migrations, secrets or deployment operations.


Final review caught that the normal Cypress inventory includes `Locales/pulse`
but originally lacked its control API. The dedicated runner and shared CI API
now reuse `createPulseBrowserFixture`; no duplicate endpoint implementation.
The existing browser-runner Node suite checks filtered notes/votes, group member
paging, figure errors/reset and the unrelated CIP archive route. The locale spec
accepts either the dedicated fixture URL or the standard CI backend URL.

## Local verification

Node 26.13.1 and pnpm 12.21.0, frozen lockfile. Final frontend suite: 3,900
passing tests in 412 files (six workers). Both TypeScript projects, frontend
formatting, lint (0 errors, 72 inherited warnings), and production build pass.
The normal CI command was run locally with `CYPRESS_SPEC=Locales/pulse.cy.ts`:
all 18 journeys pass with the standard network guard and a production build.
Dedicated locale runs also pass at 375/1280 pixels; the existing three bundle
journeys and native CDP Enter/Space regression pass after fixture extraction.
The 30 browser-runner Node tests pass. No backend/queue production source changed;
no live chain, native-speaker review, spoken screen-reader output or Safari claim.

The shared spec waits for a single hydrated vote before checking its links:
production navigation briefly exposed both old and settled copies. It does not
select the first duplicate or weaken the assertion. Pulse's loopback-only API
pass-through retains the shared test guard for all unrelated and remote URLs.
The timing inventory also restores an inherited missing comments-spec entry,
using the existing 12-second default. Remote CI is not checked.

Concurrent release work was merged without rewriting pushed history. The integrated
head passes 3,900 frontend tests and the normal production browser-CI locale
command (18/18). Native language and screen-reader gates remain pending.
