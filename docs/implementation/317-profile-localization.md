# #317 — profile, voter and owner localization

Started: 2026-11-29T11:13:02Z. Target: `release/2.0.0`.

## Locked contract

- R1: Phase 7 message keys exist in all six catalogs, with nonempty translations,
  matching ICU arguments and no accidental English fallback sentences.
- R2: Counts use ICU plurals and locale number/date formatting, including 0, 1,
  2 and 37; German voting power uses **Stimmgewicht** consistently with #299.
- R3: Preserve DRep, CIP-129, IPFS, JSON-LD and ada; never translate authored
  names, statements or reference labels. Unknown source language is not guessed.
- R4: Publishing disclosures retain public-copyability, non-on-chain hosting,
  persistent IPFS and transaction/fee/separate-free-ownership-proof meaning.
  Submission outcomes must remain distinguishable without English.
- R5: Cover metadata, headings, accessible identities, errors and the public,
  Delegators, voter, Edit, Advanced, claim, Review, hosting and submission states.
- R6: Running-site checks at 375 and 1280 px in every language; inspect navigation,
  badges, owner notices and actions for overlap/clipping.
- R7: Named native-speaker review/date for each language, including English,
  recorded on #317 by a maintainer. Review corrections land in language-only MRs
  with running-site screenshots, as in #270/#286. Technical tests are not approval.

## Sources and decisions

Read #317, its comments and linked predecessor/build/design requirements; repository
README, CONTRIBUTING, AGENTS, CLAUDE, frontend README, localization and wallet
localization guides, #299 implementation record, UI spec 06 and release stack
spec 07. Discovery includes hidden and ignored project paths. `.spec`, `.claude`
and CLAUDE's referenced constitution do not exist in this release checkout.
The current ticket/spec overrides stale Jest/Yarn references.

The question window offered preparatory drafts and checks, not invented community
sign-off. No reviewers are supplied. No outside contact is authorized. One shared
preparatory MR does not replace the per-language human correction MRs. Keep Draft
and leave #317's status unchanged until acceptance blockers are resolved.

## Community review record

| Language           | Reviewer | Date    | Correction MR / running-site evidence |
| ------------------ | -------- | ------- | ------------------------------------- |
| English            | Pending  | Pending | Pending                               |
| German             | Pending  | Pending | Pending                               |
| Swahili            | Pending  | Pending | Pending                               |
| Vietnamese         | Pending  | Pending | Pending                               |
| Japanese           | Pending  | Pending | Pending                               |
| Simplified Chinese | Pending  | Pending | Pending                               |

## Blockers

Native-speaker approval cannot be supplied by automated translation or technical
checks. #315 hosting and #316 signing/submission are dependencies: their final
message inventory must be integrated before full Phase 7 acceptance. Source at
start: `2ef43b4a` (#325 merged). #315 then merged as `fc643f05`; this
branch was rebased onto it before its first push and includes its hosting catalog.
#316 remains outstanding. Existing legacy submission copy is not accepted as the
final #316 inventory.

## Implementation and technical acceptance

The stable Phase 7 namespaces are `voter`, `profileStates`, `profileFrame`,
`profileEdit`, `profilePublic`, `delegators`, `claimEntry`, `profileOwner`,
`profileMetadata`, `profileReview` and `profileHosting`: 377 source leaves per
catalog after adding localized parser/document diagnostics. All retain their ICU
arguments. Narrow invariant names and the punctuation-only metadata title are
explicitly allowlisted; no blanket exemption for whole English sentences.
Counts use ICU plurals, including `other`-only forms in Japanese, Chinese and
Vietnamese. The existing locale-aware date/number formatters remain in use.

Drafts preserve treasury enacted-versus-rejected meaning. Review's public,
hosting and transaction disclosures are each one sentence, with all original
qualifications retained, including persistent IPFS, no delegation/vote and the
separate free ownership proof. The link-count error explicitly says each kind.

Original names, statements and link labels retain their text. Declared JSON-LD
`@language` tags are canonicalized; unknown source language uses `lang=""`, not
an inferred interface language. Public headings, breadcrumb names, quoted
statements, reference labels, voter targets and Review values are protected with
`translate="no"`. Table controls within quoted content retain the UI language.
Automatic option names use the existing translated directory labels in headings
and metadata. Voter metadata is localized while retaining noindex.

A production browser regression exposed English validation-summary links despite
translated inline fields. Form summaries, image errors, Advanced JSON-LD and
Review now share the localized validation boundary. Raw parser diagnostics do not
leak into other languages; syntax errors retain their line number. Validators,
limits, backend responses and blocking behavior are unchanged.

## Reproduction

Use Node 26.13.1 and pnpm 12.21.0. From `frontend`:

```sh
pnpm install --frozen-lockfile
pnpm format
pnpm lint
pnpm typecheck
pnpm test --maxWorkers=2
CHROME_BIN="${CHROME_BIN:?Set CHROME_BIN to an installed Chrome executable}" \
PROFILE_BROWSER_API_PORT=39998 \
PROFILE_BROWSER_SPEC=cypress/fixturesBrowser/profileLocales.cy.ts \
node scripts/test-profile-browser.mjs
```

The browser command builds with the isolated fake API address, runs direct-GET
metadata/profile checks, then the six-locale fixture journeys at 375 and 1280 px.
It never submits a real transaction or uploads to a real IPFS service. The
optional `PROFILE_BROWSER_REUSE_BUILD=1` is only valid with a build made with the
same API address, network and source revision, and the script refuses it
without `PROFILE_BROWSER_API_PORT`. Do not reuse an arbitrary build.
The fixture suite is intentionally outside the sharded release e2e inventory.

## Verification limitations

Native-speaker reading, full-state text-fit/overlap review, Preview wallets,
live IPFS, native screen readers and independent Penpot parity are not established
by fixture tests. Current retained browser journeys sample public Profile,
Delegators, Voter, Edit/Advanced/errors, Review and self-host error/ready gating.
#316's final four submission outcomes still need translation and review after
that dependency lands. The retained legacy claim form for an unclaimed owner
(`NewProfile`, `NewProfileForm`, `ProfileUploadCard` and their alerts/modals,
reached from `/dreps/workflow/profile/new`) is still English-only: #313 kept it
pending the shared claim-proof journey, so it is outside these catalogs until
that journey replaces it. Do not mark #317 complete or manufacture sign-off.

The remote GitNexus index did not resolve the new profile symbols and its change
detector saw no changes in its own checkout, not this isolated branch. Impact is
unknown; actual callers and the full local diff were inspected. OCR 1.13.13
provided the project review rules. No clean remote graph result is claimed.
Remote CI is not checked, triggered manually or watched. `app-preview` and
`production` remain human-only, untouched. No new environment variable, migration,
secret, dependency or feature-specific deployment step is introduced.

## Local check record

Frontend full suite: 1,917 tests in 206 files pass with two workers. Formatting,
lint (zero errors, 127 existing unrelated warnings), application and Cypress
type projects, and the production build pass on Node 26.13.1/pnpm 12.21.0.
Touched frontend files are warning-free. Backend: 770 tests pass, 34 existing
SQL-dependent cases skipped; queue: 125 tests pass, three existing SQL cases
skipped. Both service production builds, lint and non-mutating format checks
pass. No deployed database, Redis or remote infrastructure was used.

Inline adversarial review includes all changed files, including the eight test
files OCR excludes from its default list. Catalog sentence/ICU/protocol checks,
rendered-source language tests, metadata tests and shared validation tests pass.
No unresolved code-level findings are claimed as language acceptance: community
review and the deferred #316 inventory remain blockers.

Final production check: all 24 fixture journeys pass, with retries disabled,
across six languages at 375 and 1280 px. Direct GET checks cover every profile
tab's status, title, canonical, robots and automatic option behavior. Native
Chrome Enter/Escape opens/closes the treasury explanation and restores focus;
figure definitions work on focus. This is keyboard verification, not native
screen-reader or native-speaker acceptance. Forty-eight running-page screenshots
are provided in the handoff evidence, not committed as scratch images.

All 32 changed files were reviewed inline, including eight test files excluded
by OCR's default list; none was skipped. The final technical diff has no open
code-level findings. Keep this preparatory MR Draft; leave #317's status unchanged.
