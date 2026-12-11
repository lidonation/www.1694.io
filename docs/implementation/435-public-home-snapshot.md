# Public Home snapshot verification (#435)

## Delivery

The existing static Home introduction and #450 activity SSR are preserved. A
public metrics loader now seeds `['metrics']` in the same request-local query
client and hydration boundary. Metrics and activity start concurrently with
five-second independent bounds, no redirects, only an Accept header and
`no-store`. The backend's public metrics cache remains authoritative; no new
frontend shared cache or private/session query is introduced.

The metrics allowlist preserves unknown nullable amounts/provenance and discards
unknown fields. The same validator protects client refresh. Invalid payloads are
errors, never fabricated empty successes. Metrics use a 60-second query freshness
window to avoid a duplicate mount fetch. Existing retry/check-again controls
replace data only after success, retaining dated figures during failures.
Initial server failures use the existing localized unavailable panels; a genuine
successful client response supersedes them. Unknown metrics provenance also
suppresses the activity list's Current epoch claim.

The allowlist follows the backend `GovernanceOutlookMetrics` wire shape. The
legacy `totalGovernanceActions` field (renamed `totalProposals` in the backend)
is not required: requiring it rejected every real response. Contract tests cover
the release backend shape and the older minimal production shape. When stale
figures are retained after a failed refresh, the error panel's Try again is the
only retry control. Both public Home loads share `getPublicJson`, which holds the
bounded, credential-free fetch boundary.

## Evidence

Node 26.13.1, pnpm 12.21.0. Frontend formatting, lint (0 errors, 85 existing
warnings), app/Cypress types, production build and 2,580 Vitest tests pass.
Tests first failed on missing metrics HTML and missing unavailable states, then
passed with implementation. Retained tests cover concurrent loading, public
allowlisting and abort handling, source dates, unknown treasury values, seeded
mounts without a duplicate request, malformed/outage refresh retention, recovery
and activity provenance. The existing Home axe and agent-control tests pass.

`frontend/scripts/test-home-snapshot.mjs` verifies real Next production responses
and Chrome hydration, fresh/partial/stale/down fixtures, static discovery and
DRep links, absence of unknown private fields from HTML/hydration, no credential
forwarding, no hydration mismatch, and 812 remaining visible until a successful
refresh changes it to 813. No CSS, layout or new copy was introduced.

The [machine evidence](evidence/435-home-snapshot.json) compares three alternating
cold-browser HTTP-cache navigations against target a5022777, with both server
processes warm and a localhost API delayed 150ms per public request. No CPU or
network throttling. Median first figures: baseline 1,120.8ms (1,054.6–1,235.4),
seeded 418.1ms (275.6–443.6). Median TTFB: baseline 51.0ms, seeded 44.0ms; Next
streams shell bytes before the figures, so TTFB alone is not the useful-content
metric. These are local lab observations, not field CWV or production guarantees.

## Runtime-configured release images

The Preview image is built with a placeholder for its public API URL. Before
this follow-up, the Home route was prerendered with that invalid URL and saved
both unavailable panels, even though client fetches succeeded after startup.
Home now waits for a request before starting the two public reads. The API
paths, allowlists, timeouts and hydration keys are unchanged.

The production Home fixture supports the release entrypoint path documented
in the frontend README. With a placeholder build and a healthy API supplied
only at startup, the prior build failed the fresh raw-HTML check; the fixed
build passed fresh, partial, stale and outage HTML, no-store response policy,
credential isolation, and browser refresh without a duplicate metrics fetch.
After Preview deploys the follow-up, read `/en` without executing JavaScript
and confirm both public snapshots appear when their APIs are healthy. Client
recovery or a local fixture pass alone does not satisfy that deployed check.

## Baseline limitations and rollout

- Backend/queue formatting, lint, types and builds pass (existing lint warnings).
  With isolated PostgreSQL, queue has 198 passing and 25 opt-in skipped tests.
  Backend has 1,002 passing, 99 opt-in skipped and two failures: CIP30 claim proof
  and the corresponding valid-message claim service case. Both failures were
  reproduced on unchanged target a5022777; no backend/claim code was changed.
  Missing-database failures from the initial broad run were removed by using a
  disposable local cluster. The full repository is therefore not all green.
- GitNexus's remote index cannot analyze this isolated clone's diff and does not
  resolve current Home symbols. Its older metrics hook reports LOW impact.
  Direct caller inspection and full frontend checks supplement it; no false
  graph-clean claim. OCR rules and every changed file are reviewed inline.
- #435 has no configured Status widget. Labels must remain unchanged, rather
  than relabelling it to simulate In Review.
- Human: review/merge the MR, then use the normal `app-preview` and `production`
  manual deployment jobs as appropriate and inspect raw Home HTML on the correct
  source network. `weblate_screenshots` is optional and unchanged. No new manual
  job, migration, environment variable or special go-live operation is needed.
- Remote CI was not checked, retried, manually triggered or watched. No merge or
  deployment was performed. Modern Web Guidance was searched for dated rendering
  and date display; no matching guide applied to this server hydration change.
