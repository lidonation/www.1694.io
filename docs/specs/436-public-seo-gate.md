# Public SEO response regression gate (#436)

Target: `release/2.0.0`. Source: work item #436, all three system notes,
related #271/#255 and their discussions, and the approved 28 November SEO audit.

## Locked requirements

- R1: One focused fixture-backed gate uses existing Vitest, Cypress and the
  production-build browser runner; no new framework or live backend is required.
- R2: Inspect script-stripped HTTP HTML for title, description, canonical,
  robots, visible public content and HTML language alternates. Inspect raw HTTP
  Link alternates separately. Compare against explicit expectations, not against
  another production helper implementing the same policy.
- R3: Cover Home, About, CIP, directory pagination/filter queries, a published
  DRep, missing/malformed DRep IDs, bare known/unknown paths, locale unknown
  paths, voter noindex and coming-later routes. Assert direct HTTP statuses,
  without following redirects, and GET/HEAD parity for missing resources.
- R4: Crawl actual same-origin global navigation hrefs, rejecting non-localized
  or dead destinations, and verify localized directory record links. Exercise
  metadata after hydration, not just serialized React flight data.
- R5: Prove the validator rejects missing canonical, unknown-path 200, dead or
  bare global href, content only in scripts, wrong canonical/query, robot-policy
  drift and missing/disagreeing HTTP alternates. Reuse #428's local HTTP fixture
  and chart regression tests for Preview header policy versus production page
  policy: Next itself does not own the environment-level gateway header.
- R6: Emit the source/build SHA separately from deployment evidence. Local runs
  have no deployment SHA. Do not equate any previous Preview rollout to this build.

## Slices and interfaces

1. A pure test-only response validator accepts a `Document`, numeric HTTP status,
   raw Link/X-Robots-Tag headers and an explicit expectation. Returns diagnostic
   strings; both Vitest failure injections and Cypress use it.
2. Add deterministic directory and public-DRep records to the existing loopback
   API fixture without changing other profile/archive fixture behavior. Add one
   active Cypress SEO spec (automatic inventory discovery) and focused selection
   to the existing runner. A focused shell entrypoint includes #428 policy tests.
3. Run all frontend checks and production browser coverage; document provenance,
   boundaries and remaining deployment checks.

## Scope and provenance

Read root AGENTS/CLAUDE/CONTRIBUTING/README, frontend README, specs 07/430/428,
frontend/browser CI contracts, shell/navigation and metadata/query/status code,
existing browser fixtures and runner tests, and CI job selection/manual rules.
The referenced `.claude/docs` constitution/template and `.spec` are absent in
fresh release source; the GitLab wiki is empty. This spec follows the established
tracked `docs/specs` convention. No frontend UI or runtime code is changed.
Question-window default: route-specific migrations remain with their tickets.
Proposal pages still use client data and voter pages are intentionally noindex;
this gate does not certify their public-content migration or release SEO readiness.
No external navigation, remote CI trigger, deployment or index submission occurs.
