# Independent CIP reader delivery (#433)

## Sources and scope

- Work item #433 and the approved release SEO audit, CP4 (28 November 2026).
- Delivered reader #266 and historical archive #267; UI spec 03 section 6.2.
- AGENTS.md, CLAUDE.md, CONTRIBUTING.md, frontend README and stack spec 07.
- Current release source inspected at `6fffdb9d`.
- The referenced `.claude/docs` constitution/spec directory is absent in this
  checkout. This record supplies the ticket-specific implementation contract.

## Locked contract

| Requirement | Observable contract |
| --- | --- |
| R1 | A ready document's heading, body and source details render while archive page one remains pending. |
| R2 | Archive pending has its own localized loading status and the existing history anchor, not an outage notice. |
| R3 | Archive success supplies the unchanged paged client; failure logs server-side and supplies null for the existing truthful error/retry UI. |
| R4 | Document ready/stale/error states remain independent of archive availability. Existing last-good cache, sanitation, links and source dates are unchanged. |

`Page` starts the existing `loadHistoryPage()` request before awaiting
`loadCip()`, so both requests still run concurrently, and maps a rejection to
the existing null-initial state. It awaits only `loadCip()`. Its existing
`history: ReactNode` slot contains a React Suspense boundary whose small async
server component awaits that pending archive promise. The fallback
(`ConversationHistoryLoading`) and `ConversationHistory` share one
`ConversationHistoryFrame` (section, `cip-history` styles, history anchor
heading and Closed badge), so the anchor's scroll margin applies while loading.
No API, schema or client state changes.

## Slices and verification

1. Lock this contract (no new shared type or API needed).
2. Test-first streaming delivery, archive pending/success/failure and independent
   document states; implement the server boundary.
3. Run frontend format, lint, typecheck, complete Vitest suite and production build;
   verify raw HTTP streaming with a warm fixture and held archive response.
   Review the entire final diff inline with `/lido-pr`.

Keep source-loader, CipReader and ConversationHistory regression tests for cache
outages, sanitation, provenance, retry, pagination and reading-position recovery.
The performance invariant is causal, not a new millisecond budget: document bytes
must arrive before the test releases the archive response. No LCP improvement is
claimed from that assertion.

## Decisions and release boundaries

- Target `release/2.0.0` per project and linked-ticket guidance.
- This is a latency bug fix, not a source-pipeline rewrite or archive import.
- No new dependencies, copy or behavior primitives. No deployment or remote CI
  triggering/watching; pipeline status is not checked unless explicitly observed.
- GitNexus's shared index does not contain this route (impact risk UNKNOWN).
  Direct source inspection and reference search are the fallback; no low-risk
  graph result is claimed.

## Local acceptance evidence

- Before implementation the retained streaming test failed with no heading bytes
  while archive page one was held unresolved. The same test passes after the
  boundary change, for current/saved/error document states crossed with archive
  success/failure (six cases). It renders the actual reader and archive UI.
- Production HTTP smoke checks used `pnpm build` then `pnpm start` on loopback,
  a disposable `CIP1694_CACHE_DIR` populated using `ci/browser-archive.mjs`'s
  `cipSourceSnapshot`, and a local archive fixture holding page one open until
  document/error HTML, source details and the history placeholder arrived.
  A test-process-only fetch shim supplied the checked-in CIP markdown or a 503
  for the two GitHub source URLs. No application fetch code was changed.
- Five combinations passed: warm/up/success, warm/down/failure,
  due/down/failure, cold/up/failure, cold/down/success (cache/GitHub/archive).
  The fixture released archive success or 503 only after observing useful HTML.
  With a new local server for each case, TTFB ranged 625-1560 ms and complete
  document/error plus fallback HTML arrived in 658-2054 ms. These are fixture
  smoke timings, not production benchmarks or LCP measurements.
- Full frontend format, lint, typecheck, 249 Vitest files (2365 tests) and
  production build passed. Existing unrelated lint warnings remain; changed
  files have no lint warnings. No backend or queue code was changed.
- The shared GitNexus server cannot read the isolated clone for detect_changes;
  its analysis is unavailable, not a clean graph result. Reviewed the complete
  git diff and searched loader call sites directly instead.

## Human release checks

Remote CI not checked. No pipeline was manually triggered, retried or watched.
`app-preview` is manual when `DEPLOY_WEBSITE=true`; `production` is manual for
main with that variable. `weblate_screenshots` is optional/manual/allow-failure
on the protected release branch with that variable. No job is triggered here.
A maintainer should verify streaming through the deployment's proxy/CDN as part
of the release smoke check; a proxy that buffers responses can hide streaming.
