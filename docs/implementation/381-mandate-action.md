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

Use the #372 envelope (`imported` action / `not imported` ID+reason / null), validating action identity and canonical tally fields. Export the existing cycle-summary tally schema rather than maintaining a second tally contract. Unknown partial facts remain unavailable, never zero.

Slices: contract; tests first; opt-in shared presentation and wrapper; route integration; verification and inline adversarial review.
