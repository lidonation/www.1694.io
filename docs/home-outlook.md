# Home opening and Governance Outlook (#263)

Target: `release/2.0.0`. Sources: issue #263 and its full discussion/linked tickets;
`docs/specs/ui-ux/03-design-system-and-shell.md` sections 2–5; metrics spec #261;
stack decisions spec 07; AGENTS.md; frontend README and the ui-sdk docs.
Penpot file 567e025f-9099-812e-8008-f346ae1e37b3, page 08 Home, revision 2191
was inspected for exact opening copy, metrics layout and all six languages.

## Contract

The additive #261 response fields are optional in the client type to tolerate an
older backend. Missing data displays a dash, never a misleading zero. Ada values
are already in ada; do not divide by one million. Voting power is its own split
and total, not legacy totalVotingPower. Actions use totalProposals, not the
unrelated legacy totalGovernanceActions count. Source network uses the configured
network. Treasury values carry their own epoch.

`isMetricsStale` is shared with future #296: >24 hours or >=2 epochs behind.
Unknown, invalid or future provenance is conservatively stale. The caller provides
its current clock so boundaries are deterministic in tests. No fabricated update
time, epoch or source. Lower home regions stay with #264.

## Requirements and slices

- R1: localized h1, sentence, named search, two links and query routing.
- R2: reusable DRep and voting-power figures, complete text equivalents, short ada.
- R3: action/treasury figures, source, actual snapshot freshness, analytics link.
- R4: loading, failure/retry, stale/check-again, partial/unknown values.
- R5: single shared freshness constants and boundary tests (#296 reuse).
- R6: two-cycle CSS pulse; no restart on refresh; reduced motion and invalid states.
- R7: responsive 375/768/1280/1536, themes and German/Japanese wrapping.
- R8: accessibility, keyboard and browser search verification; local full checks.

Slices: shared contract/freshness (R5); home and reusable figures (R1–R4, R6–R7);
verification, browser regressions and documentation (R8).

## Verification

From `frontend/`: `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`,
`pnpm build` and `pnpm test:icons-bundle`. Browser coverage runs through
`node ci/run-browser-tests.mjs` from the repository root, which builds production
assets and runs the Cypress suite with all API calls intercepted.

`frontend/cypress/e2e/Home/home.cy.ts` covers search, 375/768/1280/1536 in both
themes, German/Japanese phone reflow, failure/retry, reduced motion, mid-animation
geometry, two-cycle termination and refresh without restart.
`frontend/src/tests/components/HomeOpening.test.tsx` covers every panel state,
partial/null fields, relative update age, text alternatives, agent access and axe
scans; `frontend/src/tests/lib/metricsFreshness.test.ts` covers the freshness
boundaries. The stacked chart colours are action-primary, border-control and
accent-text, matching the current Penpot marks.

## Rollout checks

- Community review of the recovery, error and freshness copy in all locales.
- Human comparison with the rendered Penpot boards (structural inspection and
  implementation renders are not a pixel-parity audit).
- A production data-source smoke check of `/misc/metrics`.

Known upstream issue, not caused by this feature: `frontend/cypress/e2e/cip-reader.cy.ts`
visits `/en/dev/cip-reader`, while `frontend/next.config.js` leaves `*.dev.tsx`
routes out of production builds, so those specs fail under the production browser
runner. Track and fix it separately; do not expose development routes in
production to pass it.
