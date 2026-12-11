# Governance action localization (#425)

Target: `release/2.0.0`. Implements spec `ui-ux/14-governance-actions.md`
section 8 and #425's 30 November Weblate amendment.

## Locked contract

- R1: All six catalogs contain identical, nonempty governanceActionRoutes,
  governanceActionList, governanceActionVoters, governanceActionDetail,
  governanceActionCards, governanceActionStates and governanceActionVotes key sets.
  Shared financial widgets also receive budgetFigures and cycleSummary drafts.
  English feature files are consolidated into en.json, not maintained twice.
- R2: Reuse governanceReference type/status and votesTab Yes/No/Abstain words;
  a missing vote uses governanceReference.vote.notVoted, not Abstain.
- R3: Original titles, abstracts, group/cycle/proposal names remain unchanged;
  keep source language/translate=no marking and do not manufacture hreflang
  alternatives for original-language action bodies.
- R4: Exercise list/detail/votes in all six locales at 375 and 1280 pixels,
  including source/freshness, headings/metadata and error states. Layout, not
  shortened translations, handles longer labels.
- R5: Extend the existing manual Weblate screenshot pipeline with English
  governance-action screen/state captures at both widths and rendered-key
  associations. Production builds must exclude capture code.
- R6: Native speakers correct and approve drafts in Weblate. Darlington supplies
  reviewers (#462). Record names/dates only after actual review; code/tests are
  not sign-off. No reviewer invitations, Weblate approvals or deployments here.

## Provenance and boundaries

Read #425 and its comments/links; #327, #336, #361, #389, #417–424,
#459, #461–463; AGENTS.md, CLAUDE.md, frontend README, docs/localization.md,
docs/translating.md, stack decisions, CI and existing capture/fixture runners.
The .claude/docs constitution/spec paths mentioned in CLAUDE.md do not exist
in this checkout; current docs/specs and the ticket govern this task.
Penpot page 25, including linked English and five-language draft boards, is
reference copy only. Existing glossary targets take precedence over those drafts.

Native review/Preview acceptance and the protected manual weblate_screenshots
job require humans after deployment. Do not mark any language approved here.
