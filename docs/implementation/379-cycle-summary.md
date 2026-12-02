# Cycle summary cards (#379)

Started 2026-12-02T21:04:21Z. Base and target: release/2.0.0.

## Sources and decisions

Read ticket #379 and notes, linked #245/#371/#375/#376/#382/#389/#390 context,
root AGENTS/CLAUDE/README/CONTRIBUTING, frontend README, release stack decisions,
budget spec 09 and the #371/#375 implementation contracts. Legacy .claude
constitution/spec paths are absent; current docs/specs apply. Isolated checkout
has no hidden or adjacent project guidance. The graph points to the superseded
/proposals page; text/import inspection supplements its unknown impact result.

The existing directory figures have no four-card h3 shell and use a phone fold,
so consume their token vocabulary, not their layout or missing-data dashes.
Reuse FigureBySource, FigureStub, Skeleton and the #326 value formatters unchanged.
Static cards add no widget roles. Existing links/formatters supply UI SDK behavior.
#376 frame/group-card work, #380 charts, #389 translations and #390 human/native
acceptance remain separate. Summary goes below the current group/cycle heading.
The menu's defaultCycle resolves selection independently of filtered list reads.
No API sample data is persisted. Source text and step labels remain as published.

## Locked contract and slices

Frontend DTO mirrors backend cycle-summary.contract.ts (existing #371 contract).
Only group and cycle enter the summary request/query key; abort on scope change.
S1: contract and request hook. S2: three four-card sets and source adapter.
S3: list integration, regression/a11y/browser checks, docs and adversarial review.

## Requirements

| ID | Contract |
| --- | --- |
| R1 | Three exclusive sets of four cards, driven by API kind |
| R2 | Group/cycle-only request; filtering never changes summary or refetches |
| R3 | Source figures, chain first, own-report difference/agreement; no-group row |
| R4 | Zero return and scoped scan; missing is a stub, failed is never stale |
| R5 | Lump-sum action date and only eligible voting bodies |
| R6 | Ordered textual bar legends with non-colour patterns |
| R7 | Four skeletons/four request-error cards; partial source errors explicit |
| R8 | Hidden h2/four h3, token layout 1/2/4 at 768/1280, both themes |
| R9 | Catalog strings, full exact ADA outside bars, group's own step/deadline |

## Upstream limitation

#371 cannot supply numeric scoped returns for some not-imported cycles (notably
Intersect 2026). Preserve its not-imported state instead of manufacturing zero.
Numeric zero is displayed when measured. This upstream evidence gate remains.
