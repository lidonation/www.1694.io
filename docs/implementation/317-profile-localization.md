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

| Language | Reviewer | Date | Correction MR / running-site evidence |
| --- | --- | --- | --- |
| English | Pending | Pending | Pending |
| German | Pending | Pending | Pending |
| Swahili | Pending | Pending | Pending |
| Vietnamese | Pending | Pending | Pending |
| Japanese | Pending | Pending | Pending |
| Simplified Chinese | Pending | Pending | Pending |

## Blockers

Native-speaker approval cannot be supplied by automated translation or technical
checks. #315 hosting and #316 signing/submission are dependencies: their final
message inventory must be integrated before full Phase 7 acceptance. Source at
start: `2ef43b4a` (#325 merged); #315 is still Draft !681.
