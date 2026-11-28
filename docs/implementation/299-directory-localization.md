# #299 — directory localization

Started: 2026-11-28T18:59:30Z. Target: `release/2.0.0`.

## Locked contract

- R1: Every `directory` message in English exists in all five translated catalogs,
  retains its ICU arguments, and contains no English fallback sentence. This
  includes metadata, headings, result labels, recovery states and accessible names.
- R2: Result counts (plain, filtered, search) and the Show DReps action are whole
  ICU plural messages; format 0, 1, 2 and 37 in all six locales. Japanese, Chinese
  and Vietnamese use only `other`; Swahili puts the number after DRep.
- R3: Use **Stimmgewicht** on the German home page and directory.
- R4: Translate automatic voting option names in the list as well as the
  off-page delegation notice. Keep DRep, CIP-129 and ada literal.
- R5: DRep-authored names remain unchanged and are marked `translate="no"`;
  unknown source language is marked `lang=""`, never guessed from the UI locale.
  Translated automatic options and unnamed fallbacks inherit the UI locale.
- R6: Check the directory at 375 and 1280 px in all six locales, including
  search/filter/sort, empty, error, stale, names-unavailable and ID controls.
- R7: Record each community reviewer's name and date in the MR. Model-generated
  drafts and automated tests are not human sign-off; leave Draft while missing.

The existing message keys/API shapes stay stable. No backend/schema changes.
Existing metadata uses `directory.metaTitle` and `directory.lead`.

## Sources and decisions

Read #299 and its comments/links; dependencies #292–297; predecessor translation
work #251, #270 and #286; parent design #239; README, frontend README,
CONTRIBUTING, AGENTS, CLAUDE; UI spec 05; stack decisions spec 07; dependency
upgrade notes; locale loader, message tests, directory components and CI.
Repository discovery includes hidden files: no `.spec`, `.claude` or the
constitution path referenced by CLAUDE exists in this release checkout.
The current ticket/spec and release stack decisions override stale dev/Yarn/Jest
instructions. No speculative language detection or backend language claim.

Default after the question window: one preparatory MR for #299, not the separate
per-language correction MRs prescribed specifically for #286. Retain existing
translations where already present except German terminology and ICU forms.
Wallet/GovTool localized-name equivalence still requires community verification.
No community reviewers have been supplied; never invent reviewers or dates.
No external outreach is authorized; a Lido Nation human arranges community review.

## Review record

| Language           | Reviewer     | Date | Status  |
| ------------------ | ------------ | ---- | ------- |
| German             | Not supplied | —    | Pending |
| Swahili            | Not supplied | —    | Pending |
| Vietnamese         | Not supplied | —    | Pending |
| Japanese           | Not supplied | —    | Pending |
| Simplified Chinese | Not supplied | —    | Pending |

## Local verification and continuation

Final integration base: `e10af41a2` from `release/2.0.0`. The two target updates
were integrated before the first push; no pushed history was rewritten.
Final checks use Node 26.13.1 and pnpm 12.21.0. All 1,473 frontend unit tests,
751 backend tests and 128 queue tests pass. Backend and queue SQL cases use a
fresh isolated PostgreSQL instance, so none of those cases were skipped.
Frontend formatting, lint (zero errors, existing unrelated warnings), both
application/Cypress type projects, backend/queue types and lint, and both
service production builds pass. Real quota PostgreSQL and Redis/BullMQ
integration checks pass. No deployed service or shared database was used.

The retained catalog tests parse ICU arguments, exercise every directory message
at counts 0, 1, 2 and 37, reject English fallback sentences outside a narrow
invariant-label allowlist, and require the original-name rich-text boundary.
Rendering tests cover localized automatic rows and unmodified names in all six
locales. The browser spec covers metadata, headings, descriptive links, controls,
original names, full-ID panel, expanded figures, filters and the empty/error/stale/
names-unavailable states at 375 and 1280 px. Existing responsive/axe/state tests
remain enabled with retries disabled. Initial tests failed on the untranslated
sentences, non-ICU counts, German inconsistency and untranslated automatic rows.

The first six-worker frontend run hit an unrelated conversation-history timeout;
it passed in isolation and all full two-worker reruns passed without relaxing
assertions or timeouts. Final package suites use two workers each (no more than
six concurrent test workers across this run).

Inherited verification limits, reproduced in a clean release-target archive:

- Backend HTTP suite: 12 tests pass; `drep-claim.e2e-spec.ts` has no test suite,
  and `app.e2e-spec.ts` times out while setting up the full AppModule health test.
- Browser-runner contract: 20 of 21 pass. The newly merged voter overview spec
  lacks its `Voters/overview.cy.ts` timing entry. This feature adds its fixture-only
  language spec outside the sharded public spec inventory; no timing gate,
  quarantine or unrelated voter file was changed.
- Frontend CI contracts (9), scheduler contracts (6) and image contracts (7) pass.

Inline adversarial review covers the full target-to-feature diff, including tests
excluded by OCR. OCR v1.13.13 supplied project rules. Zero open code findings;
automatic-option translation selection is shared by row/card and off-page note.
The only dependency change declares the existing transitive ICU parser as an
exact-pinned devDependency so tests can parse messages without a fragile regex.

GitNexus impact reported unknown risk (no callers resolved); text inspection
confirmed DirectoryResults as the table's caller. The remote change detector
cannot access this isolated checkout, so its error was not treated as a scope
check. Actual Git diff review and local regression tests provide the scope check.
Remote CI is not checked, manually triggered or watched. The human-only
`app-preview` and `production` jobs remain untouched for the release deployer.
No new deployment step, migration, environment variable or per-feature go-live
charge is introduced.

R7 and wallet/GovTool wording equivalence remain open on community review.
On 2026-11-28 the ticket owner chose to merge this preparatory work into
`release/2.0.0` and move #299 to In Review with that review still pending; this
is not community sign-off. Do not invent reviewer names/dates or deploy on the
strength of this merge. Continuation: collect each language's reviewer/date and
corrections on #299, land corrections as follow-up MRs, then rerun the message
and browser checks before #299 closes.

The adversarial review before merge aligned the German directory on the informal
register its lead and recovery copy already use (`Dein DRep`,
`Du delegierst an …`), with a catalog test; the formal home and About pages are
unchanged.

Final release integration exposed one directory harness regression: #306 now
checks a profile's existence before serving its public URL, but the directory
fixture server only served list responses. The existing profile-link/new-tab
browser test correctly failed with 404 (93/94, all 12 language walks passed).
The harness now serves the known fixture credential's CIP-129 and lookup aliases
only, with the same DRep identity. Unknown profiles still return 404. The test's
200-status assertion is unchanged; no production route or test gate is weakened.

Representative German and Japanese 375px captures were visually inspected:
translated recovery and control labels wrap, German terminology is consistent,
and the long mixed-script DRep name remains original. Cypress stitched captures
can repeat a floating ID panel during scroll capture; the dedicated ID interaction
checks, not the stitched image, establish panel behavior. Captures are embedded
in the checked HTML handoff rather than committed as scratch images.

Final production verification after the fixture correction: all 94 browser tests
pass across nine specs, including all 12 six-locale/width walks and the unchanged
profile-link assertion. The production build, streamed first-paint and
script-stripped public HTTP checks pass. Final inline review has zero open code
findings across 17 changed files; generated lockfile importer changes are checked
against the exact development dependency pin. All other inherited limits and
community-review blockers above remain explicit.
