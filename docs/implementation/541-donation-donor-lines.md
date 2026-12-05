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
- GitNexus cannot resolve DonationRows, DonationTransaction or donationCells. Manual search confirms all are private to TreasuryCards and the only caller is the donations table; shared Table and chart plot paths remain unchanged. Graph results do not prove safety.
- No new dependencies, secrets, variables, migrations, deployment or CI action.
