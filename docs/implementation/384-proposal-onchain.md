# Proposal on-chain sections (#384)

Started 2026-12-03T12:51:33Z. Base and target: `release/2.0.0`.

## Requirements and contracts

- R1 On-chain/award/programme header: group/cycle/step status, trusted action title, vendor/contract or administrator, shared single-action link and requested/awarded/paid facts.
- R2 Five ordered h2 sections; ordered funding steps with their group's names, location and progress in words.
- R3 Whole hash#index, CIP-129, anchor/hash, every recipient/script flag and amount, deposit; shared named copy confirmation and explorer-preference links. Awards identify their recipient, transaction and group action, never an action of their own.
- R4 Type/outcome, supplied lifecycle epochs/dates, canonical tally rows and counts; no pool tally for treasury withdrawals. Never invent dates or thresholds.
- R5 ADA distribution and five-part legend, matched-link provenance and contract/source read dates. Non-ADA progress consumes actual milestone counts and amounts, never converts to ADA.
- R6 Per-source award and round figures, including both rounds; preserve reported quotations and explicit missing-group figures. Overall group reports are separate from cycle reports.
- R7 Returns distinguish shared/unattributable cycle or group totals, measured zero with scan scope, and unavailable data. Unknown paid remains the shared wallet-link stub.
- R8 English message bundle, tokens/UI SDK, full identifier reflow, metric-adjusted title fallback for the ADA glyph, semantic outline and responsive/theme accessibility checks.

The frame keeps its existing `action` presence flag. A separate bounded `onchain` projection retains only allowlisted public fields from the API record. Malformed subsection data becomes unavailable, not guessed money or a lost proposal. Overall published figures are added to the backend record as `overallReportedFigures`, separate from the existing combined reports list. DAO round totals reuse the canonical cycle summary reader and validate the returned group/cycle. Both-round chain totals exist only when both full round figures exist; the sum is labelled as such. Round reports come from their round's summary, overall reports from the group record. Strings remain quotations.

## Sources and decisions

Issue #384, discussion and linked dependencies; merged budget specification; root AGENTS/CLAUDE, READMEs/CONTRIBUTING, stack decisions, CI and implementation notes #372/#383; proposal record, cycle summary, shared tally/copy/explorer/figure contracts; installed UI SDK beta.10 guidance and typography guidance. No .spec or .claude guidance exists in this clean checkout. Existing project tokens and shell govern, not a new visual system.

Penpot get-file returned HTTP 502; board revision and pixel parity are unverified. GitNexus cannot find ProposalPage, proposalTitle or ProposalRecordService.findOne, and rejects the isolated clone for detect_changes. Direct imports, route consumers, whole local diff and regression tests replace that unavailable graph coverage, not a claimed clean graph check.

Scope is the five sections and their frame integration. No wallet mutation, live importer, translation into other languages, merge or deployment. The off-chain fixture now has `action:null`; its previous placeholder action made it an on-chain record after integration. The initial summary regression failure was reproduced on unchanged release. The latest release already contains an equivalent selector fix; the rebase kept that upstream version, with no change to that test in this feature diff.

## Verification

Node 26.13.1, pnpm 12.21.0. Final frontend regression run: 3,496 tests passed in 375 files (six workers). Backend: 1,488 tests passed in 151 files; queue: 285 tests passed in 30 files (two workers per server package) using self-owned disposable PostgreSQL 17 on loopback 19885. Initial server runs without test URLs failed mandatory SQL setup, not assertions; rerun with all test database URLs set passed, with no skips. All three builds and type checks passed; lint has zero errors and existing warnings (frontend 81, backend 1188, queue 692). Changed files pass formatting. A simultaneous Next build/typecheck raced on generated .next types; the typecheck passed after build settled. No rules, assertions or hooks were weakened.

Four Cypress cases cover four groups at 320/1280px in light/dark, ordered headings, full IDs, no article overflow, axe including contrast, named copy activation and focus. A separate real Chromium keyboard check copied the full CIP-129 ID with native Enter. Cypress Electron's keyboard synthesis did not activate the native button, so its retained test uses focused click; it is not represented as a native-keyboard pass. jsdom axe passes the four groups. Stablecoin 3-of-12, unknown financials, award identity, full recipients, non-voting pools, mismatched source figures and missing-round non-partial totals have retained unit tests. Screenshots are sample fixture data, not live-chain evidence.

The final focused checks were rerun after boundary/date/source hardening and header contract integration. Production route fixture/readback and native assistive-technology acceptance remain separate from this development-fixture browser pass.

## Upstream limitations and rollout

Amaru, DAO and AlphaGrowth cycles are still deferred by the catalogue because required dates are absent. Do not invent dates to admit them. No live stablecoin counts or vendor-contract reader is added; the UI uses validated imported data. The proposal record does not yet expose both DAO distribution-transaction source links, so the Round totals source row is explicitly unavailable unless named distribution sources are supplied. Do not turn generic Koios documentation into a claim that those two transactions were read. These are data/import boundaries, not fabricated zeros.

No new secret, migration, environment variable or feature flag. Existing manual `app-preview`, `production` and optional `weblate_screenshots` remain human-operated and untouched. Remote CI is not checked or manually triggered. No time entry until an MR containing surviving work is opened. Final inline review used OCR 1.13.13 for file/rule selection only, reviewed all 16 changed files including its five default-path exclusions, and left zero code findings after simplifying conditional rendering, removing untyped fixture mutation and validating date/amount boundaries. Latest base: 41865105. No remote push or MR has been made: publishing approval was requested and has not been received.
