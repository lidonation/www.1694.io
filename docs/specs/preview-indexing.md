# Preview indexing policy (#428)

Source: [approved work item #428](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/428)
and its release SEO audit (TECH-02). Target: `release/2.0.0`.

## Contract

- **R1 — Preview:** `searchIndexing: noindex` sets `X-Robots-Tag: noindex` at
  the existing public routing boundary. It covers GET and HEAD, all six locale
  prefixes, bare locale-bootstrap documents, redirects, unknown pages and streamed
  application responses. It is not conditional on status, content type or JavaScript.
- **R2 — Production:** `searchIndexing: page` does not set, add or remove any
  robots header. Existing page-level exclusions (including coming-later pages)
  remain authoritative. Do not send a positive `index` directive.
- **R3 — Deployment:** Preview defaults to `noindex`; `values.prod.yaml`
  explicitly selects `page`. The final Contabo routing overlay must not change
  that choice. Support both the default Gateway API and the retained Traefik
  ingress path. Preview API and assets intentionally receive the same exclusion.
  Reject unknown or null policy values rather than silently selecting a policy.
  Fail rendering if `noindex` targets a known production hostname, including when
  the production values overlay was accidentally omitted.
- **R4 — Verification:** Offline rendered-manifest tests cover both environments,
  both routing paths and the unchanged request/backend routing contract. A bounded
  read-only smoke command checks GET and HEAD on home, directory, CIP, an unknown
  page and bare bootstrap across six locales. Rollout evidence records the exact
  deployed full commit SHA (from the successful deployment job, not inferred from
  the source checkout) and image tag before running the smoke command.
- **R5 — Boundaries:** Do not change robots crawling rules, page metadata,
  canonicals, sitemaps or authentication. Never submit Preview sitemaps. Exclusion
  is a search-engine directive, not access control or proof of removal from results.

## Design

Use the existing response-header filter in `_gateway.tpl`, independent of the
Next.js build and network badge. A Preview-only namespace-local headers Middleware
provides the same behavior on legacy ingress. Production uses neither the header
filter nor that Middleware; upstream intentional `noindex` remains untouched.
Security/probe denials remain the existing 403 policy; no backend is reached.

## Test cases

1. Render Preview and production with the same image tag and final Contabo overlay;
   assert the exact header policy on frontend/API and unchanged backend references.
2. Render both environments with legacy ingress; assert the namespace-qualified
   Middleware reference occurs only in Preview, while shared middleware is retained.
3. Reject misspelled, empty, boolean and null policies; test deliberate overrides.
4. Check production emits no robots set/add/remove operation, so upstream exclusions
   are preserved; keep the existing production security-header contract green.
5. Run the HTTP smoke command against a local test fixture in both modes and prove
   it rejects a missing Preview header, production blanket noindex, missing existing
   coming-later exclusion, redirects and malformed deployment evidence.
6. After a human deploys, record the successful job's full SHA and image tag, verify
   the actual public endpoints with that same command, and retain its JSON output.
   Local fixture tests are not evidence of a live deployment or Next.js page behavior.

## Provenance and limits

Read ticket and all notes, related #251/#255 with notes, approved audit TECH-02,
root README/CONTRIBUTING/AGENTS/CLAUDE, frontend README, chart routing/schema,
CI deployment/test jobs, `.opencodereview/rule.json`, and existing gateway/environment
tests. No parent/children
were configured. No package-local agent guidance exists under chart/ci/docs.
The referenced `.claude/docs/project-constitution.md`, `.claude/docs/specs/` and
`.spec` do not exist in this isolated release checkout; this checked-in spec records
this ticket's contract, not invented missing guidance. GitNexus cannot resolve the
current proxy; no application symbol is changed by this deployment-only work.

References: [Google noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing)
requires crawl access to observe the directive;
[Gateway response headers](https://gateway-api.sigs.k8s.io/guides/user-guides/http-header-modifier/)
defines the existing `ResponseHeaderModifier` filter.
