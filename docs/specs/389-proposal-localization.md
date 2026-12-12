# Proposal localization (#389)

Target: release/2.0.0. The 30 November Weblate amendment supersedes per-language MRs.

## Locked contract

- R1: Consolidate ten English-only proposal catalogs into the six shared catalogs; remove production feature shadows and preserve ICU arguments/rich tags. Existing budgetFigures/cycleSummary stay shared.
- R2: Preserve authored group, cycle, step, title, comment, category and committee data; no generated translation of records. Reuse noteResponses hint and upload-limit keys.
- R3: Localize metadata and failure labels, retaining correct HTTP status, canonical and source-language behavior.
- R4: Extend the existing capture workflow with proposal screens/states at 375 and 1280 px; associate visible rendered keys, never all keys mechanically.
- R5: Guard six-language key parity, ICU, glossary and English-copy rules, plus proposal rendering and authored values.
- R6: Native speakers review in Weblate; names/dates remain pending until actual review. No invitations, approvals, live uploads or deployments in this change.

## Provenance and decisions

Builds on localization foundation #251, the earlier phase tickets #270, #336 and #354, the Weblate tickets #459, #461, #462 and #463, and reviewer dependency #286. Shell strings and RTL are out of scope. The Weblate reviewer register has no assigned reviewers yet, so merged code is not language approval.
