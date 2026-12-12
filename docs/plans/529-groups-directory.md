# #529 — MBOs & Groups directory

Target: `release/2.0.0`. Started 2026-12-05T06:44:27Z.

## Contract and slices

- R1: Validate the counted #526 response without losing PRAGMA, identity evidence,
  relationships or typed funding summaries. Retain the #528 legacy array during rollout.
- R2: Breadcrumb, title, lead, total and coverage precede labelled filters;
  settled result count, active summary and Reset precede Results and the card list.
- R3: Independent kind/role/name filters combine with AND; clear preserves selects,
  Reset clears all; announce once settled, retain focus and URL history.
- R4: Reuse the proposal group card's identity/logo treatment; linked h3, kind,
  independently evidenced role, wrapping description, curated relationship links.
- R5: Model, current cycle/status and sourced model-specific figures; explicit
  unavailable/historical qualifiers; PRAGMA has no financial figures or zero.
- R6: One column below 768, two above including 1536; equal row heights and
  long German content wraps at 375.
- R7: Retained component/schema coverage and production Cypress Groups journey.

Commit the data contract first, then shared identity/card and directory behavior.
Run focused TDD, full frontend format/lint/typecheck/tests/build, production
Cypress and inline adversarial review before delivery.

## Sources and boundaries

Read ticket #529 and linked #526/#528/#375/#376/#530/#536/#362, their comments,
CONTRIBUTING, README, CLAUDE/AGENTS, frontend README, UI component guide,
dependency upgrade guide and spec 15 (including sections 3, 6, 8, 12.3).
Spec 03 tokens and existing group card/figures are the visual vocabulary.
The referenced `.claude/docs/project-constitution.md`, `.claude/docs/specs`
and `.spec` do not exist in this checkout; current docs/specs apply.
Recovery expansion (#530), detail implementation (#531–535), translation and
community review (#536) and complete acceptance audit (#537) remain separate.
New chrome has draft translations in all six catalogs to satisfy the project
key/ICU guards; human language approval remains #536. Curated prose is marked
English rather than falsely translated. No fictional recipients are seeded.

Graph queries/impact calls could not resolve the newly added frontend symbols;
manual callers: MboDirectory → directory page; ProposalGroupCard → proposal
page and capture; DirectoryFrame → DRep, entity and MBO directories. Changes to
shared components must preserve their defaults. No backend changes are planned.

## Verification notes

- Initial full frontend run: 4,210 tests passed; the ten locale-key/ICU failures
  were corrected with draft translations, not new baselines. Four unrelated
  five-second timeouts occurred under shared-machine load; rerun the unchanged
  suite on an isolated machine rather than increasing timeouts or retrying them.
- Shared graph server cannot inspect this local clone; detect_changes rejected
  the path. Review the actual full diff and callers locally instead.
- Browser CI gets an opt-in directory fixture which resets after every Groups
  test; existing proposal fixture responses are unchanged by default. Added the
  new spec timing and provisional median timings for two already-missing Entity
  specs to preserve the runner's all-active-specs timing contract.
- Manual jobs remain app-preview, production, and optional weblate_screenshots
  (protected release only, allow_failure). None is triggered here.
- No native Penpot comparison, live-provider check, community language approval
  or native screen-reader conformance is claimed. Final acceptance remains #537.

## Final local evidence

All 449 frontend test files and 4,225 tests pass on Node 26.13.1 with two
workers. The exact final production build, ESLint, TypeScript and full format
check pass. The final production Chromium Groups journey passes all four
checks; the CI browser runner passes all 33 tests. Inline adversarial review
covers every changed file, including tests and docs excluded by OCR defaults.
No unresolved findings remain.

On 5 December 2026 `release/2.0.0` was merged into the branch to clear
CHANGELOG/roadmap conflicts. That merge brings executable frontend and message
changes from #514, #516 and #540, so the evidence above predates it; the review
re-ran typecheck, lint, format, the full Vitest suite and the production build
on the merged tree (see the MR's Verification section).
