# Donations donor lines (#541)

Started 2026-12-05T18:34:40Z. Target `release/2.0.0`.

## Sources and scope

Read #541 and every comment; linked #481, #540, #542, #545 and #490 and their comments; #490's approved decisions; current spec 11 §5.2.2 and §14.7; AGENTS.md, CLAUDE.md, CONTRIBUTING.md, root/frontend READMEs, stack decision 07, shared Table/Link/Badge, auth context, existing Treasury tests and CI. Legacy `.claude/docs` and `.spec` are absent in this fresh checkout; current `docs/specs` and the ticket govern. No parent/epic/attachments were supplied. Penpot page 29 read through get-page and native revision-3303 render archive inspected for donor variants and Treasury named. Modern web responsive-table/copy-button guidance and installed UI SDK docs consulted.

## Requirements and slices

- R1: Three desktop columns: transaction with date/epoch; grouped paying wallets with dividers; right-aligned whole ada. Existing Table cards below 768, amount beside transaction, labelled Paid from below.
- R2: Named DRep/entity: address/copy, linked current name, control statement, source/method/proof date in reading order. Old proof uses Last confirmed badge and omits Proved date.
- R3: Unnamed, matching authenticated session, script and no-stake cases; never infer control from connection alone. Naming actions only with handlers (#542).
- R4: Deposits have no wallets/addresses, badge, deposit kind and explanatory sentence.
- R5: One plural-aware claim action per eligible donation only with handler; one explanation under table; charts unchanged.
- R6: English strings; readable long names, visible addresses, keyboard/copy/axe and 375/768/1280 light/dark browser coverage.

Slices: shared types; DonorLine and tests; DonationRows integration/fixtures/tests; browser, documentation and inline review.

## Decisions and limits

- Dialogs/signing and five translations remain #542/#545. No API/indexer changes. `payingAddresses` stays for the existing CSV consumer.
- Use server `lastConfirmed` (strictly older than twelve calendar months); do not recompute it on the client.
- Permit natural name wrapping without line clamp or word-breaking at normal word boundaries. Preserve the address's shortened visible identifier and full accessible copy name. Grow rows rather than shrink type (design finding 10).
- Catalog tests will pin the exact pending donor keys under a single namespace and test merged English fallback; no baseline growth or invented translations.
- GitNexus cannot resolve DonationRows, DonationTransaction or donationCells. Manual search confirmed the old helpers were private to TreasuryCards. Donor rows are now a dedicated component used by the Donations table; shared Table and chart plot output remain unchanged. The native graph change detector points at a different checkout, so its zero-change result is not used as a safety claim. Graph results do not prove safety.
- No new dependencies, secrets, variables, migrations, deployment or CI action.

## Verification and review

- Components and grouped table tested first, including deliberate missing-component failures; browser all-rules axe then caught a visible-label/accessibility-name mismatch in the inherited transaction link. Its name now includes the displayed shortened hash; its destination still contains the full hash.
- Natural name wrapping and visible wallet identifiers inspected against the revision-3303 variants and named Treasury board. Desktop rows grow rather than clipping or shrinking text. The existing card frame differs from the drawing; neighboring cards are unchanged.
- Cypress native Enter needs the text event as well as keyDown/keyUp; retained browser coverage sends it through the browser protocol. Independent Chromium keyboard.press confirmed Enter and Space copy the full address without moving focus. Clipboard failures and retry are covered by component tests.
- Backend's existing entity-details HTTP fixture omitted the EntityWalletLinks migration after profile reads began using that table. Added only the existing migration to its isolated schema; all 198 backend e2e cases then passed. No backend application code changed.
- Unit test runs use at most six workers (three for the final isolated frontend run); service HTTP suites are serialized. Disposable PostgreSQL 17 and Redis only. Backend unit network settings are owned by the tests, not global environment defaults. Application HTTP tests need their mainnet and GovTool test configuration.
- The general Analytics frame browser suite finishes with five passing checks and two existing heading-depth/period-focus failures. An initial Back-navigation timing failure passed on the final run. They are outside donor rendering; do not treat its aggregate result as green. The new card axe test and responsive donor suite are verified separately.
- GitLab's Issue type has no STATUS widget or allowedStatuses. Its visible status is a label, which this workflow prohibits changing. Leave issue labels untouched rather than claim a native In Review transition.
- Dialog, signing, live-wallet and five-language acceptance remain the linked follow-up tickets; no production accessibility conformance or live-provider acceptance is claimed.

## Delivery

[MR !901](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/901) targets release/2.0.0, Ready and unmerged. Native related-issue and related-MR read-back includes project 13 / issue 541; the auto-close list is empty. Source branch is feat/541-donation-donor-lines.

Final verification: 4,325 frontend tests; backend unit/SQL suite and 198 application e2e; queue 421 tests with two optional integrations skipped and two application e2e; all package formatting, lint, types and builds. Frontend's existing 70 lint warnings are outside changed frontend files; changed frontend files and the repaired backend fixture pass strict lint. Responsive production Chrome is 10/10; the donor card passes all axe rules, native Enter/Space and overflow checks in both themes at 375/768/1280. No timeout or assertion was relaxed. Remote CI is not checked.

One time entry, Timelog 1717 on issue 541 under profd2004: development 40m (requirements/design/contracts 10m, donor/table implementation 14m, verification/review/docs 16m), review estimate 55m, go-live estimate 5m for a UI smoke check; total 1h40m. Setup mistakes and test-only waits excluded. Routine shared deployment is not billed again. No separate inline-review entry.

Keep no special local dev infrastructure. Reproduce with the pinned Node/pnpm versions and frozen installs, the frontend scripts and disposable PostgreSQL/Redis for server integration tests. Physical signing, deployed data and screen readers remain separate acceptance work. No new parser or cryptographic/monetary algorithm was introduced; retained big-decimal formatting and fixture reconciliation tests cover this change's numeric boundary.
