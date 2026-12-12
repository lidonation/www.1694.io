# Preview indexing rollout (#428)

[Contract and scope](../specs/preview-indexing.md). This is deployment configuration,
not an application-build flag: the same frontend image can be used in both environments.

## Policy and checks

- Default Preview values: `searchIndexing: noindex`; all frontend/API responses
  through the app routes receive `X-Robots-Tag: noindex`, including assets,
  locale-bootstrap documents and streamed errors. Existing security-probe denials
  remain 403 and never reach the application.
- Production overlay: `searchIndexing: page`; **no** robots header operation at
  the gateway, no indexing Middleware. Existing page-specific exclusions survive.
- Production hostnames cannot render with `noindex`, even when the production
  overlay was omitted. Invalid policy values fail schema validation.
- Gateway API and legacy ingress use the existing routing entry points. No
  Cloudflare settings, crawl rules, authentication, canonicals or sitemaps change.
  A cached CDN response might require the normal approved cache invalidation during
  rollout; this implementation does not purge it. Test the public edge, not only origin.
- Never submit Preview sitemaps. `noindex` is not authentication and does not prove
  an existing indexed result has been removed. Crawlers must be allowed to fetch it.

Local deployment tests:

```sh
python3 ci/tests/chart-search-indexing.test.py
python3 ci/tests/search-indexing-smoke.test.py
python3 ci/tests/chart-gateway.test.py
```

The smoke checker tests use a local HTTP fixture, not a deployed Next.js build or
Gateway controller. Helm contracts verify rendered API filters and ingress attachment;
live controller/Cloudflare behavior is a separate acceptance gate. The application
source, metadata and build are unchanged; no application dependency is introduced.

## Human rollout gate (not performed by this MR)

1. Merge via normal review, then deliberately run the existing manual `app-preview`
   job. Use the normal full chart deployment: `values.yaml` then
   `values.contabo.yaml`. Indexer-only jobs are not acceptance evidence. They use
   `--reuse-values`, which drops new chart defaults, so each pins its own policy
   (`noindex` Preview, `page` production). Without that pin, the first triggered
   indexer deploy after merge would fail schema validation.
2. Before checking HTTP, record the successful deployment job URL, **full 40-character
   job commit SHA**, and exact frontend image tag from the job/Helm release. Confirm
   that deployment includes this MR. Do not substitute the local checkout SHA or
   the current branch tip for the deployed job SHA.
3. Run this read-only command using those actual values and retain its JSON:

   ```sh
   python3 ci/check-search-indexing.py --environment preview \
     --deployment-sha "$DEPLOYED_FULL_SHA" \
     --deployment-job "$SUCCESSFUL_JOB_URL" \
     --image-tag "$DEPLOYED_FRONTEND_IMAGE_TAG" > preview-indexing-check.json
   ```

4. Production promotion and manual `production` job are a separate human decision.
   That job loads `values.prod.yaml` **before** `values.contabo.yaml`. Repeat with
   `--environment production`, its own SHA/job/tag, and any already-delivered
   intentional coming-later page via `--coming-later-path /en/ACTUAL-PAGE`.
   Do not assume an undelivered placeholder route exists. The public production GET
   checks also reject accidental robots meta noindex. Check its robots meta on
   GET or robots header; production HEAD need not repeat a metadata-only directive.
5. Each run checks 50 requests: GET and HEAD for bare `/` plus localized home,
   directory, CIP and unknown page across all six locales. Redirects are not
   followed; public pages must be direct 200s. Unknown-page 200/404 statuses are
   recorded without certifying unrelated HTTP status semantics. `--coming-later-path`
   adds at most 12 requests. Requests have a five-second timeout; no cookie/login
   or cross-host redirect is used. Deployment evidence is operator-supplied and
   explicitly labeled as such in the output, not independently verified by HTTP.
6. If public Preview still lacks noindex, do not claim acceptance: inspect effective
   chart values, HTTPRoute `Accepted`/`ResolvedRefs`, legacy Middleware attachments,
   upstream responses and public CDN caching. If production public pages unexpectedly
   have noindex, withhold promotion and restore the reviewed `page` policy through
   the approved deployment workflow; do not strip intentional page-level exclusions.

Manual jobs remain untouched. No merge, deployment, search submission or claim about
search-engine indexing/removal is part of local verification.
