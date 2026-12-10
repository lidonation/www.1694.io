# Public webpage JSON-LD (#437)

Target: `release/2.0.0`. Sources: work item #437, related #265/#266,
28 November release SEO audit, and the #436 regression gate.

## Requirements and contracts

- R1: one server-rendered `application/ld+json` serializer; escape `<` before
  embedding. Parsing the script must recover the original text.
- R2: emit semantic `WebSite` identity on the default localized home and
  `BreadcrumbList` on About DReps and the ready CIP reader. Use the existing
  canonical URL policy. Include the visible Home and current labels, not the
  unlinked Learn category; do not make up a destination for it.
- R3: on the ready reader, identify the English CIP as the reader's main entity
  using the visible source link, title, source creation and modification dates.
  A cached document describes the same visible snapshot. Loading/error states
  render no CIP schema. No author, publisher, ratings or search feature claims.
- R4: parse the payloads with the public SEO response fixture and compare with
  DOM labels, links, canonical and source dates; assert absence on unrelated
  pages. Record the consumer guidance and deployment baseline separately.

`WebpageJsonLd` embeds a typed webpage payload. The editorial builders accept
validated locale plus translated labels (and the reader snapshot for CIP).
They do not crawl, fetch additional data, or alter metadata, indexing or routes.

## First-party guidance and deployment baseline

- [Next.js JSON-LD](https://nextjs.org/docs/app/guides/json-ld): embed a JSON-LD
  script and escape `<` at serialization.
- [Google breadcrumb documentation](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb):
  at least two items and a typical user path. Breadcrumbs here describe the
  localized navigation; their presence does not guarantee a search appearance.
- [Google site names](https://developers.google.com/search/docs/appearance/site-names):
  site names are domain/subdomain-level, not per locale. The site's root directs
  to the localized home; the markup describes one site, not a separate `/en`
  site. No claim is made about Google's handling of the localized landing URL.
- [Schema.org TechArticle](https://schema.org/TechArticle) and
  [WebPage](https://schema.org/WebPage): model the visibly attributed document
  as the reader's main entity, not as an article published by 1694.io.
- Read-only spot check on 10 December 2026: Preview returned 200 and canonicals
  for the three English routes, with no webpage JSON-LD. Production returned 200
  for home and About DReps, 404 for the reader, and no webpage JSON-LD on those
  samples. These are pre-change observations, not rollout validation.
