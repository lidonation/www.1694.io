# Governance action routes (#416)

Started 2026-12-02T18:18:34Z. Base and target: `release/2.0.0`.

## Locked requirements

- R1: Three locale/bare routes replace the list placeholder with content-empty frames; no list, record cards, filters or votes UI is built here.
- R2: CIP-129 canonical identity, permanent redirects for percent-encoded hash#index and bare hash (index zero); valid query state survives. Invalid/missing actions return HTTP 404; service/protocol failures return HTTP 503, not an empty success.
- R3: One shared list/votes parameter parser/writer; report dropped keys; known enums, bounded positive pages, default elision and page-one reset on search/filter/sort changes.
- R4: Shared Breadcrumbs, desktop hierarchy and mobile short forms below 768px; published title with ellipsis in trail, never truncated in h1. Localized document title and exactly one h1 per frame/error.
- R5: Typed, validated anonymous public requests for list, record and votes endpoints, cancellation and unavailable/not-found distinction.
- R6: Canonical metadata preserves valid list state; all content-empty frames stay noindex. Browser locale/reload/history/ID/status checks, full affected-package checks and inline review.

## Sources, decisions and limits

Read #416 and every comment, its links #374/#417/#419/#423, design #361 and warning #418; root AGENTS/CLAUDE/CONTRIBUTING/README, stack decisions, spec 14 sections 3/4/5/8/10/11, shared-shell, localization and existing public metadata/status/request patterns, implementation receipts #374/#413/#414/#415 and CI. The isolated clone has no `.spec` or `.claude/docs` constitution/specs, no nested agent guides and no adjacent task guidance. Current tracked specs take precedence over absent historical paths. The locked spec supplies the frame; no new product design is invented.

Question window: use release/2.0.0 as ticket requires, encoded `%23` aliases (raw fragments are not sent to HTTP; no client recovery), frames only, existing bare language chooser. Route-only copy is provided in all six message files to preserve the existing typed-catalog contract. These are draft translations; full action-page localization remains #425. No contrary answer during the window. Keep published titles as supplied. No native-speaker or current Penpot parity approval claimed.

GitNexus query/impact was attempted for the current action placeholder page and proxy; neither is indexed. Risk is unknown, not low. Direct callers/source searches and proxy/inventory regressions supplement the incomplete graph. Existing shared Breadcrumbs semantics/styles are reused, not redesigned. UI SDK installed skill and React index read; no new interactive widget is needed. Modern Web Guidance breadcrumbs read; decorative separators and named ordered-list landmark follow the existing component; its current-page span and specification-mandated truncation intentionally follow project precedence.

## Slices

1. Contract and shared URL parameters (R3).
2. Typed public requests, ID normalization and actual HTTP statuses (R2/R5).
3. Server route frames, trails, metadata and production browser acceptance (R1/R4/R6).

CI is not triggered manually, polled or watched. No backend, database, indexer, wallet or deployment mutations are included. Project auto-close is enabled: never use closing keywords; native non-closing relationship must be verified, otherwise retain Refs and record the limitation.

## Implementation and local verification

- URL contract tests failed on missing parsers, then passed. All enum combinations round-trip; Unicode/reserved text, invalid pages, duplicates, unknown keys, query limits and changed-filter paging are covered. Duplicate parameters are dropped as ambiguous, and writers omit defaults. Votes defaults use authoritative record eligibility in DReps/pools/committee order; API requests always send the body explicitly.
- ID/request tests failed on missing modules, then passed. CIP-129 checksum/prefix/33-byte payload and unsigned one-byte index match the existing API. The parser needs no Node Buffer in a browser. Bounded generated locators preserve every byte. Requests omit credentials, refuse redirects, disable shared caching, honor cancellation, time out after five seconds, validate returned facts and reject a mismatched canonical record.
- Proxy tests failed on missing redirects/status gates, then passed. Canonical alias normalization happens before lookup, preserves exact query bytes and suffix, and uses 308 for GET/HEAD. Invalid IDs require no service read. A confirmed missing record is 404; transport, schema and upstream-service failures are 503. HEAD has no body. A fixed loopback error-rendering route preserves the shared shell without allowing a streamed loading boundary to turn an error into HTTP 200; no identity or arbitrary destination is forwarded. Bare routes retain the existing language chooser policy. Client/prefetch checks avoid an existence-read fan-out; page reads remain validated and render error headings.
- The three frames contain only breadcrumbs and one h1. List breadcrumbs stay full at all widths because the spec only shortens the action and votes trails. Published titles stay intact in h1 and untranslated; desktop breadcrumb titles ellipsize. Canonicals use trusted site origin and parsed state; frames and error responses remain noindex. An internal, noindex status-rendering page is inventoried like the existing profile status page.
- The legacy proposal navigation guard now distinguishes the documented `/proposals/:id/votes` API read from a page href, with deny regressions still retained. No production navigation returns to the legacy path.
- Frontend format, lint (0 errors, 81 unchanged warnings), both TypeScript projects and 3,090 tests in 323 files pass, six workers. Node browser-runner suite: 26/26, including the new fixture and existing cleanup contracts. Production build passes; production Cypress: 19/19, no retries/skips, covering all six locale/bare forms, permanent GET/HEAD aliases, known/malformed/missing/outage IDs, canonical state, reload/history, one h1, correct trails at 375/1280px in both themes, overflow and axe checks.
- Browser fixture updates reuse the existing loopback-only CI fixture service, so SSR requests run identically in focused local and ordinary CI browser runs. The new and updated route weights are measured at 34s/20s. Two existing specs lacked shard weights on the fetched base; the existing Notes localization spec receives the current median bootstrap weight, not a claimed measured duration. No specs are quarantined or disabled.
- No backend or queue source changed; their database suites are not rerun or claimed. No remote CI pipeline/job was triggered manually, retried, polled or watched. No production/Preview service, database, wallet or real chain acceptance is claimed. Native speaker, screen-reader and current Penpot parity sign-off remain human release checks, not inferred from automated accessibility results.

## Deployment handoff

After human review and merge, the release coordinator uses the existing manual `app-preview` job with website deployment enabled, then checks the route/alias/status behavior against the indexed service. Routine deployment is shared across the release, not separately billed here. `production` on main is a separate manual promotion; `weblate_screenshots` is optional/manual/allow-failure on protected release builds. No new environment variable, secret or migration is introduced. Existing #413/#414/#415 API deployment must precede use of the new frontend requests. No remote job is touched by this run.

## Inline review

OCR 1.13.13 selects 41 changed files, including nine default-excluded test files that were also reviewed. No lockfile, generated or vendored changes are skipped. The remote GitNexus index does not observe this isolated clone; its zero-change report is not evidence that this diff is safe. Direct full diff review and local tests are authoritative for this checkout.

The six review pillars covered parser boundaries and prototype keys, trusted-origin URLs, checksum and identity verification, anonymous bounded reads, untrusted titles, noindex/status behavior, shared shell ownership, component/style conventions, test value and resource cleanup. No frontend tracing/metrics instrumentation was found. Review removed nested conditionals, reused the existing header destination constant and added an occupied-port check before the focused harness can interact with a listener. No remaining implementation findings. Raw HTTP and browser checks, not a render-only test, establish error statuses. Automated axe is not a manual assistive-technology sign-off.

GitLab documents that `Related to` marks an issue related without closing it; project auto-close remains enabled and unchanged. The instance custom closing pattern is not exposed by the available settings response. No issue-created branch or explicit auto-closing relationship is used; the MR carries a non-closing reference, with related-MR read-back checked after creation. Native branch association is unverified.

Final-suite investigation found an unrelated existing profile timeout assertion seeded from `startedAt + 300001`, although the production timeout starts at `updatedAt`. If submission takes two milliseconds, the assertion has not reached that boundary. The test now uses `updatedAt + PROFILE_CONFIRMATION_WINDOW + 1`; no timeout, test retry/skip or production behavior is changed. The original failure and isolated diagnostic pass are retained in the delivery evidence, rather than hidden by reruns.
