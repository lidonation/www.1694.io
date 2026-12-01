# Shared public metadata (#430)

Target: `release/2.0.0`. Implements the approved release SEO audit's TECH-06/07
for delivered Home, About DReps and CIP-1694. Reuses `publicRouteMetadata`.

## Requirements and contracts

- R1: `publicOrigin()` returns `SITE_ORIGIN`, or `https://www.1694.io` when
  unset. Configuration must be an HTTPS origin without credentials, path,
  query or fragment. Invalid configuration fails closed. Configure the same value at build and runtime
  because static pages pre-render metadata. Request headers are
  never an authority. The locale layout uses this origin as `metadataBase`.
- R2: `publicRouteMetadata(locale, path, variant?)` remains the single canonical
  writer. Paths are code-owned, locale-prefixed, without trailing slash.
  Home (`/`), About (`/dreps`) and CIP (`/learn/cip-1694`) discard all queries
  (including tracking and fragments), because their content is not paginated.
- R3: Home uses its translated visible heading and sentence; About uses its
  translated title and lead. Both have an absolute branded title to avoid
  segment-template differences. CIP uses a localized title and a truthful
  description of the original English document, not a purported translation.
  Native Next metadata serialization preserves Unicode and escapes entities.
  The locale layout no longer supplies a site-wide English description: it
  was untranslated on every non-English route. Routes without their own
  description (proposals, noindex voter pages and Constitution/Pulse/Analytics
  placeholders) emit none until their own ticket adds a localized one.
- R4: An explicit language inventory governs both HTML and HTTP alternates.
  Home, About and directory have substantive localized editorial/interface
  content in all six catalogs. CIP's document, workstreams and conversation
  are original-language, not six translations. User-authored profile text has
  no verified translation inventory. Neither advertises language alternates.
  Unknown, placeholder, workflow, private and error routes advertise none.
  Preserve next-intl locale routing, but replace its blanket HTTP Link header
  with the same trusted-origin inventory used for page metadata. Never derive
  alternate origins from Host or forwarded headers.
- R5: Keep the delivered directory policy: index base and positive page N with
  distinct canonicals; normalized search/filter/non-default-sort variants retain
  their state with `noindex, follow`, and advertise no language alternates.
  Unknown/tracking/invalid parameters are dropped by `directoryCanonical`.
  Existing profile tab canonicals stay unchanged (including Delegators' current
  unpaginated presentation); future paginated route implementations must supply
  their own normalized variant, never silently fold page N into page 1.
- R6: Test trusted origin validation, locale/route/query variants, Unicode/entity
  strings, page generators, middleware reciprocal en/de links and exclusions.
  Verify raw script-stripped HTML and hydrated document metadata agree in a
  local production build. Count document titles, not SVG titles.

## Future consumers and boundaries

Directory/profile rebuilds already consume this helper. Proposal metadata and
sitemap (#431) must reuse it with validated public data and an explicit route
and translation inventory; route existence is not proof of indexable content.
No sitemap, redirects, live robots/Cloudflare changes, entity data migration,
translation review, or deployment is included. Do not amend in-flight tickets.
Do not treat this inventory as proof that a dynamic ID exists or page N has rows;
callers/sitemap generation must validate real published direct-200 resources.

## Provenance and decisions

Read ticket #430 and linked #249/#251/#255/#263/#265/#266/#431 and discussions,
MR !645 (directory query policy), approved release SEO audit (28 November),
root AGENTS/CLAUDE/CONTRIBUTING/README, frontend README/content guidance,
UI shell/discovery specs, stack decisions, metadata/profile/directory code,
next-intl routing docs and Next generateMetadata docs (1 December 2026).
The referenced `.claude/docs` constitution/template and `.spec` are absent in
this clean release checkout; this scoped spec supplies the testable contract.
No project wiki has been assumed to override tracked release guidance.
The question window closed with no overrides; the published defaults apply.
GitNexus impact requests for proxy/publicRouteMetadata/generateMetadata could
not resolve symbols; direct source/consumer review is the fallback, not a
claim of a clean indexed graph. No UI behavior or visual design changes.
