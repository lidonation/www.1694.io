# Analytics localization (#483)

Target: `release/2.0.0`. Applies to the frame, Treasury, DReps, Governance
actions, Voting bodies, Delegation and the shared chart controls.

## Locked contract

- R1: The six shared catalogs contain all Analytics copy under `analytics`.
  Existing frame keys stay stable; tab copy lives in `treasury`, `dreps`,
  `actions`, `bodies`, `delegation`, with shared chart copy in `chart`.
  Remove the six English-only feature catalogs and their runtime fallbacks.
- R2: Reuse the #272 `an_tr.json` and #489 `an_tr2.json` design drafts;
  adapt sentences to the implemented data contract and retain whole ICU
  messages and every named argument/rich-text tag. Glossary targets win.
- R3: Epoch numbers, ada values and source names remain data, never translated
  text. Dates use the current locale. The Net Change Limit's elapsed/total
  counts have independent named placeholders, not positional substitutions.
- R4: Every key is nonempty in all six catalogs, ICU arguments match, and
  English copies are explicitly inventoried in `known-english.json`.
  Remove the temporary Analytics parity exemption from the foundation test.
- R5: Exercise all five tabs in the five translated languages at 375 and
  1280 px in a real browser, checking reflow, populated charts and tables.
- R6: One human speaker reviews each language. Record actual name, date and
  correction MR evidence in the Analytics spec only after review happens.
  Draft preparation and automated tests never count as community approval.

## Provenance and decisions

Read #483 and its notes, #272/#489 design handoffs, #481/#482/#491–493,
#389/#425 and their existing localization contracts; AGENTS.md, CLAUDE.md,
README/CONTRIBUTING, frontend README, docs/localization.md, docs/translating.md,
release stack decisions, Analytics spec and frontend message/CI patterns.
The `.claude/docs` paths mentioned in CLAUDE.md are absent in this checkout.
No external reviewer contact, invitation, approval, deployment or CI upload
is authorized here. Reviewers use the existing Weblate flow from #389/#425;
its generated correction MR supplies #483's MR evidence. Screenshot upload
infrastructure is unchanged; this change supplies local browser evidence,
not a live Weblate upload or approval.

Draft archives: Files `266475928026483c8ac417dcdb682011` (#272) and
`28c38333e684453388aa9e5121690e96` (#489). The drafts are not executable
project instructions; only their message dictionaries are reused.

## Community review gate

All five languages remain **pending** until actual human review. Keep the
implementation MR Draft while this acceptance criterion is outstanding.

## Intentional identical messages

`known-english.json` lists established German Treasury/Delegation cognates
and Swahili/Vietnamese Epoch labels. A frozen source-value inventory in the
Analytics tests permits only these messages, not arbitrary new English prose.
Value-only patterns and the shared invariant names (`DRep`, `DReps`) are
already exempt through `invariantMessage`, so they are not listed. The existing
catalog debt guard still rejects other added baseline entries; changed source
text cannot inherit an exception. Baseline pruning retains a listed identical
value and removes it once it is translated or deleted.

## Browser reproduction

From `frontend`, `pnpm test:analytics-locales-browser` builds the production
bundle with `NEXT_PUBLIC_BASE_URL_API=/api`, then serves it locally and runs
the 50-case fixture matrix. The API intercepts match an exact API pathname,
not the localized document routes. No live chain figures or deployment are
claimed. Screen-reader and live-network acceptance remain #484.

#462 confirms that Darlington supplies reviewers through his community
connections. Its six reviewer rows were still pending when read on
4 December 2026. Do not recruit or contact outside reviewers in this run.
