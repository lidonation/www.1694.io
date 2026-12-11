# Cycle mandate action (#381)

Started 2026-12-03T10:41:12Z. Base and target: `release/2.0.0`.

## Locked requirements

- R1 Reuse the governance reference card and canonical tally/link components; no parallel card or URL builder.
- R2 Compact mandate under the list group card: one h2, badges, source title as text, short/copyable ID, vote summary and meaning.
- R3 Full mandate in the proposal side column: per-body sentences/bars/thresholds, non-voting stake explanation, cast counts, lifecycle and withdrawals.
- R4 Null mandate renders no card, heading, wrapper or spacing. Configured but unavailable is distinct.
- R5 Info shows pools where returned; Treasury excludes pools and explains why. No invented tallies or thresholds.
- R6 Shared two-link preference semantics; single-link proposal rows unchanged; open voting has the shared branded GovTool CTA before reference links.
- R7 Message-catalog copy, token styling, semantic headings, both themes, responsive and accessibility checks.
- R8 Wire both list and current detail routes without taking unrelated pending MRs.

## Sources and decisions

Ticket and every note, linked build/design issues and notes; root AGENTS/CLAUDE, README, CONTRIBUTING, roadmap, stack decisions, CI, frontend README; budget spec 09 and governance spec 07; existing #372/#328/#324 records and live code. `.claude/docs` and `.spec` are absent in this fresh checkout; the tracked approved specs apply. No adjacent project-specific guidance exists in the isolated scratch directory. UI SDK installed skill and React index read. Modern Web Guidance accessibility consulted. Penpot page 18 read via authenticated get-page API, including compact/full/open-voting boards; supplied IDs retained as the design baseline. The giant whole-file export is not the working baseline.

Question window: use existing release routes, not unmerged #383; preserve shared link-builder availability gate. The current gate supplies GovTool and AdaStat while the internal page is disabled (the builder's documented fallback), not a newly invented mandate-specific fallback. Target and English-only scope explicit. Naming: feat/381-mandate-action.

The remote GitNexus index resolves obsolete proposal paths and not current governance symbols. Impact is UNKNOWN, not low; direct caller search identifies Votes, Impact, Timeline, capture and submitted-action fixtures. Changes must be opt-in and those regressions run. Connector cannot inspect this scratch clone; use local diff/caller checks as additional evidence, not a claimed graph pass.

## Contract and slices

Use the #372 envelope (`imported` action / `not imported` ID+reason / null), validating action identity and canonical tally fields. Use the shared governanceTally schema extracted by #380 rather than maintaining a second tally contract. Unknown partial facts remain unavailable, never zero.

Slices: contract; tests first; opt-in shared presentation and wrapper; route integration; verification and inline adversarial review.

## Verification

- Initial component test failed because MandateActionCard did not exist; shared-card implementation then passed 93 focused checks.
- Initial base: 358 files, 3,358 tests passed. Rebased final results are recorded below.
- Browser: eight checks pass at 375/768/1280/1536 px, light/dark, seven fixture states in both forms; per-card axe including rendered contrast, geometry/reflow, Treasury pool exclusion and twelve additional production proposal checks including anonymous raw HTML with mandate facts. Fixture pages deliberately show repeated independent forms, so axe is scoped per card to avoid treating repeated CTA fixture landmarks as one production page. No axe rule disabled. The harness injects the unbundled axe script into the application window (Cypress-bundled axe runs in another realm).
- Screenshots are evidence of rendering, not by-eye design sign-off. Penpot text/structure and implemented token geometry compared; full pixel parity, native screen-reader and live Preview data acceptance remain #390.
- List uses the independent group/cycle metadata query and server seed, never filter-dependent list state. After #383 merged, both numeric and source-only pages use ProposalPage: the default mandate fills its source-stack slot after the decision. No legacy page changes remain. Both envelope boundaries validate and retain only mandate fields; malformed mandates show an isolated warning instead of erasing the proposal.
- No backend or queue code changes; their independent test/infrastructure suites were not run.
- No remote CI observation, triggering, manual jobs, merge or deployment.

## Reproduction

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm format && pnpm lint && pnpm typecheck
pnpm test --maxWorkers=6
NEXT_PUBLIC_NETWORK_ID=1 NEXT_PUBLIC_BASE_URL_API=/api/ pnpm build
NEXT_PUBLIC_NETWORK_ID=1 NEXT_PUBLIC_BASE_URL_API=/api/ DEV_BROWSER_WIDTH=1600 DEV_BROWSER_PATH=/en/dev/mandate-action DEV_BROWSER_WARM_PATHS=/en/cardano-governance-proposals/1 DEV_BROWSER_SPEC=cypress/dev/mandateAction.cy.ts pnpm test:feedback-browser
```

## Target refresh and final review

Before first push, fetched release HEAD 63b3d805. #376/#380/#383/#419 had merged. Rebased locally, removed superseded legacy integration, adopted the shared governanceTally schema and connected ProposalPage's intended mandate slot. The action link availability flag remains false in the shared builder, so this feature does not switch it globally.

Review corrections: preserve whitespace-only title fallback; remove introduced nested ternaries/loose equality; reuse canonical lovelace conversion and the shared tally type instead of a field-normalization copy. Updated the pending-search regression's before/after request predicate to count the same exact metadata endpoint, excluding #380's separate summary request; also assert the mandate remains visible throughout. Browser fixture visits once, then changes viewport/theme without data mutations; avoids the development HMR reload race without retries or ignored exceptions. Production navigation has twelve independent checks.

OCR 1.13.13 supplied per-file rules. Review every source, test, fixture and doc in the final diff. No frontend tracing/metrics instrumentation changed. GitNexus connector still cannot access the isolated checkout; graph result unavailable. No claim of graph completeness.

Final local result on Node 26.13.1/pnpm 12.21.0: 368 test files and 3,412 tests pass at six workers; format, lint (0 errors, 81 legacy warnings), both type projects and production build pass. Twelve production proposal journeys/raw-HTML checks plus eight responsive/theme/axe checks pass (20 browser checks). The final upstream refresh remains 63b3d805. No code change since these checks other than this evidence record.

Association safety: project auto-close is enabled; instance issue_closing_pattern is null (default). GitLab's current managing-issues documentation distinguishes non-closing Related to references. Use Related to #381 only, never closing keywords; verify native related-MR read-back and empty closes_issues.
