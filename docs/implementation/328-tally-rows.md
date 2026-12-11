# #328: API-driven tally rows

Target: `release/2.0.0`. Source: issue #328, spec 07 sections 7.2 and 18,
including the 29 November 2026 decisions and #438's seated-count contract.

## Contract

`GovernanceTallyRows` accepts the existing `GovernanceTally` API shape (partial
only for older consumers), plus `infoAction` and `muted` presentation flags.
`votingBodies` alone determines row membership/order. An absent list renders
nothing, never a guessed set of bodies. A listed body without its tally is
unavailable. No denominator, eligibility or threshold rule lives in the client.
Committee sentences require all seated counts and both percentages; raw cast
counts cannot substitute. Zero is real; a 0%/0% row (zero denominator) keeps its
sentence but draws no bar. Percentages and thresholds use the reader's locale
percent format (German "58,4 %"), and the info-action state comes from the
card reference's own type. Static sentences carry the information;
bars and threshold marks are decorative, never interactive widgets.

## Scope

Full Votes and Impact cards use the existing tally slot. Compact Timeline cards
stay unchanged. The submission card removes the final computed threshold call;
its search endpoint has no tally, so the detail endpoint supplies it by action ID.
Lifecycle and expiration display remain separate from tally state.
All six catalogs have draft tally messages and locale-aware numbers.
Community review belongs to #336; these translations are not approved. Historical source completeness belongs to #440–#442. This UI
must show unavailable values faithfully and does not certify live-data readiness.

## Evidence and limitations

The GitNexus index predates the merged reference-card swap: threshold removal
was rated HIGH with deleted callers. Current imports are reviewed directly;
unknown/missing symbol results are not a low-risk verdict. Referenced `.claude`
constitution/spec files are absent in this checkout; the tracked `docs/specs`
and root guides apply. The old HTML design upload returned 404; spec section 18
and page-16 handoff are the corrected source, not the stale samples on other pages
recorded in #439 note 62615. No shared design source is modified.

## Verification

Node 26.13.1, pnpm 12.21.0; frozen lockfiles, six test workers maximum.
`GovernanceTallyRows.test.tsx` covers row selection, unavailable and zero states,
bootstrap, info, seated counts, locale formatting, labelled groups and axe.
`GovernanceTallyIntegration.test.tsx` covers Votes insertion/muting and submission
detail success/failure; `GovernanceReferenceSwap.test.tsx` covers Impact adoption.
`pnpm test:tallies-browser` runs the retained Cypress fixture at 375,
768 and 1280px in both themes: 14 states, contrast at least 4.5:1, reflow,
2px gaps, minimum segment sizes, filled tracks, threshold position and muted No.
The fixture route is development-only and is excluded from production builds.
Static bars have no focus target or interaction. This is not a human
screen-reader test or a claim of complete Penpot parity or live-chain acceptance.

The pre-existing feedback and Footer Cypress scripts both declared a global
`luminance` function. Making feedback a module isolates it without changing
assertions. Catalog parity requires all six draft catalogs to share keys.
