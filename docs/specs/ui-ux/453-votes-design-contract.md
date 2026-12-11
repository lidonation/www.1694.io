# Votes redraw contract (#453)

| Field | Value |
| --- | --- |
| Ticket | [#453](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/453) |
| Status | Implemented design projection; production and community gates separate |
| Code baseline | `release/2.0.0`, `0e2b563473dbce344015daa0d324d9e370b1dcb3` |
| Design source | Penpot file `567e025f-9099-812e-8008-f346ae1e37b3`, read 2519, final 2700 |

Design-only branch from `release/2.0.0`. Started 2026-11-30T12:22:14Z.

## Requirements

- R1: Read live source/revision; preserve existing board IDs, shared components and interaction targets. Incremental projection only; never replay old base.json.
- R2: Invariant closed-while-registered summary, independent of list filters and open actions.
- R3: Open/closed/unknown absence wording, hollow muted mark, no vote date or rationale; single did_not_vote filter.
- R4: Target journey clears filters, locates current page, opens available rationale and visibly focuses card; failed lookup differs from confirmed absence. Out-of-range preserves filters.
- R5: Full #332 recovery family and retained-data/partial-failure compositions; source/stale share last-success provenance. Null is not zero.
- R6: Retain #439 complementary tallies, seated abstentions, missing values and threshold precision.
- R7: Existing viewport/theme and language-draft forms, stacked mobile labels and wrapping German select value. No community approval claim.
- R8: Matching retained prototype, durable incremental source, read/write receipts, inventory, native renders/critique and structural/interaction evidence in spec 07 section 20. Explicit omissions.

## Scope and decisions

No production application or library-master changes. Existing frame/reference/tally anatomy is the baseline. #331/#332 own implementation; #336 owns language review; #337 owns production evidence. Five-minute question window elapsed without amendments; ticket target and full design-only scope retained. Historical export receipts are not live acceptance. No native issue association will be claimed without verified non-closing semantics.

## Sources

#453 and notes; linked #331/#332/#336/#337; #439/#241/#458; spec 07 sections 5/18/20, current AGENTS/CLAUDE, README/CONTRIBUTING and CI; #454 native rendering method; current external generator bundle 0625a7bede3d44fb9fe119ee89b2dbe7. Approved #331 v2 and #332 handoff/prototype/evidence downloaded via GitLab uploads API. Live page 16 read with get-page, metadata revision 2519 with pointer-map feature support. `.claude` constitution/spec paths absent. Impeccable core read; companion reference files unavailable.

## Verification boundaries

Synthetic standalone behaviour is not production/SSR/screen-reader acceptance. Application tests/builds are not applicable to design-only changes. Remote CI is not watched or manually triggered. Manual deployments app-preview/production remain untouched.

Production controls remain the installed ui-sdk Select, Button, Disclosure and focus contracts under AGENTS.md. The retained standalone fixture uses native HTML to demonstrate the approved rules; it is not a second production component system.

## Completion

Spec 07 section 20.5 is the authoritative current handoff and coverage-limit record. Live source revision 2700. GitNexus could not inspect this isolated clone through its separately hosted index; no pre-existing application symbol was modified. No new production environment, migration or deployment step. UNRELEASED stays 2.0.0 because this is release-2 design documentation, not a new application release.
