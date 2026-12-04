# Entity directory API (#497)

Target `release/2.0.0`. Sources: issue #497, spec17 sections 3–6, 10, 15, 18,
[registry contract](496-entities.md), and the governance-action list/validation patterns.
Root AGENTS/CLAUDE/GEMINI/README/CONTRIBUTING, backend README, validation spec,
dependency-upgrade notes, roadmap, CI and relevant schema/SQL/test sources apply.
The fresh isolated checkout and bounded parent/hidden/ignored search found no
`.spec` or `.claude/docs` constitution/spec directory or additional agent guides.
The checked-in UI spec and explicit implementation ticket supply the specification.

## Locked requirements

- R1: Public `GET /entities`; trimmed case-insensitive names-only substring `q`,
  seven stored `kind` values, `profile=claimed|unclaimed`, safe positive `page`.
  AND filters; fixed 24 rows. Invalid known values yield field-addressed Zod 400s;
  unknown keys strip, including pageSize/sort (backend validation convention).
- R2: Name A–Z with immutable identity tie-break; totalEntities before filtering,
  totalItems after, currentPage, itemsPerPage, totalPages. Empty/out-of-range
  requests retain counts and return an empty data array.
- R3: Slug/name/kind, exactly the three registry status values, permission-gated
  logo paths, independent action/proposal counts. No private claimant/proof fields.
  The active link projection includes Last confirmed links; age never demotes one.
- R4: Awarded uses the shared ProposalFigure contract, never a new money type.
  An organisation also serving as a group returns availability `group page` plus
  group slug/name links instead of duplicated totals. Entity-total computation is
  #499; until available the directory returns an explicit Not published figure,
  never an invented zero or a sum of un-attributable withdrawal amounts.
- R5: Public-record observation date, not import/request time. Reuse
  actionFreshness and its >2 observed epochs rule; missing epoch yields null,
  never false. The historical #496 catalogue has no recorded chain epoch.
- R6: Retained schema, real PostgreSQL and HTTP acceptance with 5/512 entities;
  route integrated into AppModule; full local verification and inline review.

## Scope and decisions

Backend only. No UI, claims, wallet proofs, public mutations or remote deployment.
Questions were offered together with defaults for five minutes. No answer arrived;
use the defaults. Names use case-folded C collation then immutable id, ensuring
stable pages even for equal names. Search escapes SQL wildcard characters.
Counts include the registry's network-qualified ties; no unrequested network
filter or inferred ownership is introduced. Logos require a nonblank permission
statement and only the four #496 permissioned identities can be displayed.

Freshness remains unknown when provenance lacks an epoch. A successful proposals
sync cannot freshen this independently curated directory. The minimum recorded
public observation date gives conservative age across the entire directory,
independent of filters and pagination; entity-authored edits cannot freshen it.
Import receipts are not public-record reads. No new migration or seed is required.

## Remaining dependency

#499 has not delivered entity Awarded aggregates. This MR must remain Draft until
that dependency is integrated and its amount/zero/not-attributable cases verified,
or the scope is explicitly narrowed. Do not mark the issue In Review prematurely.

## Verification

Recorded at delivery. Tests use disposable PostgreSQL and random schemas only.
Shared release jobs app-preview and production remain human-triggered and untouched;
weblate_screenshots is optional/manual/allow-failure, irrelevant to this API-only MR.

## Slice verification and graph review

Schema 13/13 and PostgreSQL/HTTP 12/12 pass. Full backend unit/SQL tests, lint,
typecheck, Nest build and production build pass with disposable fixture URLs.
The first full run without database URLs failed four mandatory setup guards;
all URLs were then supplied and the complete suite rerun, not skipped or weakened.
New code has zero lint warnings; existing package warning baseline is unchanged.

GitNexus 1.6.12 indexed this isolated checkout (FTS unavailable; call graph usable).
The staged six-file change contains only new directory code and AppModule wiring.
Its aggregate critical/410-flow warning originates at the new SQL test's `query`
spy reaching the shared TypeORM query graph, not an edit to shared SQL execution.
Direct EntitiesService impact is low (two direct/four upstream references, no
reported flows); AppModule's direct bootstrap impact is low. Actual diff and
caller inspection confirm no existing database method or chain reader was changed.
