# #459 — translation catalog contract

Target: `release/2.0.0`. Started 2026-11-30T08:56:51Z.

## Requirements and slices

- R1: Six UTF-8 CSV glossaries at `frontend/messages/glossary/<locale>.csv`,
  with `source,target,explanation`, identical unique source sets and nonempty
  targets and English reviewer explanations. Use profile, directory and voter
  terminology first, then governance reference for terms absent there.
- R2: Align reference Yes/No/did-not-vote values with the profile in ja/sw/zh/vi.
  Record protocol-name decisions; do not clean up legacy namespaces here.
- R3: Catalog-wide identical-English guard, with narrow invariant values and
  placeholder/quotation-only messages. `known-english.json` lists existing debt.
- R4: Exact glossary matching wherever English equals a source term. Enforce
  governanceReference, preferences and future namespaces without exceptions.
  `known-glossary-drift.json` records only existing legacy mismatches.
- R5: Both baselines equal current debt (no stale entries), and only shrink
  against the Git merge base. Tests must reject added/reintroduced exceptions.
  The first introduction is bounded by the merge-base catalogs, not new keys.
- R6: Parse ICU in every namespace; argument and rich-text tag identities match
  English, including arguments nested in select/plural/tag branches.
- R7: AI draft every Preferences message in de/ja/sw/zh/vi, preserving brands,
  UTC and interpolation. Render German/Japanese title, chips and saved status.
- R8: Document same-MR six-catalog drafts, glossary use, shrinking debt, and the
  Weblate CSV compatibility check deferred to #461. Native review is separate.

Slices: contract; glossary + guards + alignment (R1–R6); Preferences + docs
(R7–R8); full verification and inline adversarial review.

## Locked data shapes

Glossary CSV uses standard quoted fields (commas, escaped quotes, newlines), no
runtime dependency. Both baseline JSON files map each non-English locale to a
sorted, unique array of dotted message keys. Baselines are key-specific, never
namespace-wide exemptions. Invariants match whole values, never substrings.

GitLab frontend jobs need full history for the monotonic guard. MR checks compare
`CI_MERGE_REQUEST_DIFF_BASE_SHA`; branch checks compare `CI_COMMIT_BEFORE_SHA`;
local checks default to the merge base with `origin/release/2.0.0`. An explicit
`CATALOG_BASE_REF` can select another target. Missing history is an error, not a
silent bypass. No test fetches from the network.

## Sources, scope and decisions

Read #459 and all its notes; related #336/#461 and linked #325/#270/#299/#317/
#327/#328/#264 bodies and comments; README, CONTRIBUTING, AGENTS, CLAUDE,
frontend README, localization guide, #317 record and release stack decisions.
Bounded hidden/ignored discovery in this fresh checkout found no `.spec` or
`.claude` directory, including CLAUDE's referenced constitution/template.
This ticket is the current specification; this document locks its test contract.
No UI structure, backend, glossary-component deployment or reviewer recruitment
is included. Existing timeline/home translation debt remains frozen, not fixed.
Native-speaker approval belongs in Weblate; drafts are not approval.

GitNexus query returned inconsistent unrelated symbol metadata; impact on the
existing test helper `keys` returned not found/UNKNOWN. Do not claim a clean
indexed blast-radius check. Runtime symbols are unchanged; inspect the complete
local diff and callers directly.

## Verification and handoff

- Six glossaries contain 34 terms each. German/Swahili DReps follows the existing
  directory abbreviation. Swahili Stake pools and Swahili/Vietnamese Hard fork
  are translated drafts, not claims of native-speaker approval.
- Preferences has 37 keys per locale: 36 translated leaves plus invariant UTC.
  Removed 180 English-copy exceptions. Remaining English debt by locale is
  de 183, ja 165, sw 168, zh 165, vi 168. Legacy term exceptions are
  de 12, ja 11, sw 18, zh 12, vi 13. Current target includes untranslated
  Timeline work absent from the ticket's older English-copy count.
- Test-first failures: absent glossary/baseline files; then German/Japanese
  Preferences titles still equal to English. Both became green with their slices.
- After rebasing onto `ea2a30c4` (including #452): 2,175 frontend tests in 227
  files, 961 backend tests in 91 files, 223 queue tests in 22 files pass.
  PostgreSQL tests used disposable per-package databases, with no skipped SQL
  cases. The local database was stopped afterward.
- Frontend format, lint, both type projects and production build pass. Lint has
  101 pre-existing warnings outside touched files; touched test files are clean.
  Backend/queue lint, nonmutating format and production compilation also pass.
  The frontend CI, browser CI and auto-cancel configuration tests pass (20 total).
- Built-site browser checks: en/de/ja/sw/zh/vi at 375 and 1280 px, 12 journeys.
  Open Preferences, choose Dark, verify localized saved feedback and UTC, check
  dialog/page horizontal overflow and width, then dismiss with Escape.
  No uncaught page errors. This is not native-speaker or screen-reader approval.
- Inline adversarial review covers all changed files, including CSV glossaries
  and tests excluded by OCR's default selection. OCR 1.13.13 supplied applicable
  rules. GitNexus detect_changes cannot inspect this isolated checkout because
  its server uses a separate repository path; local diff and tests are the
  available evidence. No clean remote graph result is claimed.
- Remote CI is not checked, manually triggered or watched. No merge/deployment.
  Existing `app-preview` and `production` deployment jobs remain manual and
  untouched. No new deployment step, variable, secret, migration or dependency.
  Weblate CSV glossary import/TBX compatibility belongs to #461; community
  corrections and approval remain the separate review workflow.

## Review fixes (lido-pr-fix)

- Preferences named controls that do not exist with those words: the German
  theme title and help pointed at a "Darstellung" button the header labels
  "Design", ja/sw/vi system and sw light differed from the header theme menu,
  and the ja/sw explorer help quoted a "View transaction" label other than the
  one their catalogs show. Drafts now reuse the shell and transaction labels;
  a six-locale test enforces it. German keeps "Wie auf dem Gerät" for system,
  because the header's "System" is an English copy the guard rejects.
- The profile vote-word check now includes German.
- The merge base resolves in the guard suite's `beforeAll`, so missing history
  fails only the guards, with an error naming the ref and `CATALOG_BASE_REF`.
  `catalogBaseRef` selection order is unit-tested, and the frontend CI contract
  test pins `GIT_DEPTH: "0"` on the unit job.
- Open decision, not changed: the English-copy guard has no per-locale
  allowance for words that are correct when identical to English (German
  "System", "Status", "Feedback"). New keys cannot use them; see the MR thread.
