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
