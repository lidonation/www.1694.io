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

Question window: use release/2.0.0 as ticket requires, encoded `%23` aliases (raw fragments are not sent to HTTP; no client recovery), frames only, existing bare language chooser. New copy lives in English messages and uses the existing fallback pending #425, consistent with the following build tickets. No contrary answer during the window. Keep published titles as supplied. No native-speaker or current Penpot parity approval claimed.

GitNexus query/impact was attempted for the current action placeholder page and proxy; neither is indexed. Risk is unknown, not low. Direct callers/source searches and proxy/inventory regressions supplement the incomplete graph. Existing shared Breadcrumbs semantics/styles are reused, not redesigned. UI SDK installed skill and React index read; no new interactive widget is needed. Modern Web Guidance breadcrumbs read; decorative separators and named ordered-list landmark follow the existing component; its current-page span and specification-mandated truncation intentionally follow project precedence.

## Slices

1. Contract and shared URL parameters (R3).
2. Typed public requests, ID normalization and actual HTTP statuses (R2/R5).
3. Server route frames, trails, metadata and production browser acceptance (R1/R4/R6).

CI is not triggered manually, polled or watched. No backend, database, indexer, wallet or deployment mutations are included. Project auto-close is enabled: never use closing keywords; native non-closing relationship must be verified, otherwise retain Refs and record the limitation.
