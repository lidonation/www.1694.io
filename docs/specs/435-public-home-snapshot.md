# Public home snapshot (#435)

Target: `release/2.0.0`. Sources: #435 and all comments, linked #261–264
and discussions, approved 28 November release SEO audit, Home spec 03 §5,
metrics contract #261, Timeline contract #450, stack decisions 07, AGENTS.md,
CLAUDE.md, CONTRIBUTING.md, frontend README and current query architecture.
The referenced `.claude` constitution/spec directory and `.spec` are absent in
this clean clone and bounded project parent; this document locks the ticket's
contract. No conflicting external project instructions were found.

## Requirements

- R1: Anonymous HTML contains dated public Governance Outlook figures, or explicit
  unavailable text, retaining source/network and unknown/stale distinctions.
- R2: Retain the existing seven-item public activity snapshot, linked DReps/actions
  and static discovery content; no directory/profile SSR or layout redesign.
- R3: Fetch metrics and activity concurrently, each bounded to five seconds,
  without user headers, redirects, or frontend shared caching. Only allowlisted
  public response fields enter hydration; never introduce a private query.
- R4: Hydrate the existing metrics and activity query keys. Refresh keeps seeded
  values until replacement succeeds; server failures remain honest until recovery.
  Unknown amounts stay unknown, real zero stays zero, stale data stays labelled.
- R5: Prove raw HTML, outage/partial/stale cases, request isolation and hydration;
  compare controlled cold navigations without claiming field CWV improvements.

## Locked contract and slices

`metricsQueryKey = ['metrics']`; public metrics use the existing `Metrics` wire
shape, allowlisted at the fetch boundary, with nullable optional provenance and
amounts unchanged. No request-time timestamp substitutes for source freshness.
The page uses one request-local QueryClient for both successful seeds. Optional
`initialUnavailable` flags render the existing error/retry treatment when the
server failed and no client data is available. These are not synthetic successes
in the query cache. Successful query data supersedes the flags.

Slices: shared metrics contract; public loader + Home hydration/fallbacks;
regression, production fixture timing/browser verification and final review.
Use existing public `misc/activity` (visibility filtered in backend activity SQL),
limit 7 and ₳500 floor. No new persistent cache: backend metrics already cache
public results for 60 seconds; frontend fetches use `no-store`.

## Guidance limitations and assumptions

GitNexus resolves the older metrics hook with two callers and LOW risk, but not
current GovernanceOutlook; page impact is UNKNOWN. Direct caller searches and
full regression coverage supplement the graph, not a claimed clean index.
No design primitives, copy or layout are added: existing error panels and buttons
are reused. Directory/profile SSR, private wallet state and backend changes are
out of scope. Human deployment/source-network validation remains required.
