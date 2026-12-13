# Funding cycle summary (#371)

`GET /funding-groups/:group/cycles/:cycle/summary` is a public, read-only endpoint.
Only the two path parameters select data. Search, filters and pagination do not
participate. Unknown groups and cycles follow the funding registry's 404 contract.
A successful read is public-cacheable for 60 seconds; an attempted source read
that fails yields a partial response with `Cache-Control: no-store`. No session
or private credentials are used for serving historical figures. The existing
proposal metrics route and list are unchanged.

## Response contract

`backend/src/funding-groups/cycle-summary.contract.ts` defines three cards objects,
each with four keys: `open-per-proposal`, `closed-per-proposal`, and `lump-sum`.
`open` and `not-started` use the open per-proposal set. A per-proposal cycle in
`ongoing` is in administration, not open for proposals, and uses the historical
set. Lump-sum groups use the lump-sum set regardless of cycle state.

- An available figure contains its value, source name, URL and date read. A
  missing or failed figure has no `value`; it contains a reason and its source
  if one is known. `not published`, `not imported`, and `failed` are distinct.
- Chain amounts and ADA differences are decimal integer strings in lovelace.
  Counts are JSON numbers. A group's numeric report is retained in the units in
  which it was quoted (ADA for `*_ada` rows); a textual report stays a quotation.
  Differences are absolute and null when the sources are not comparable.
- A chart is absent unless data supports it. Step counts may carry the group's
  source if the step occurred off chain. The on-chain/not-linked chart uses the
  off-chain submission count and measured on-chain count. A contract milestone
  that is scheduled is not counted as funds released to a programme, and funds
  released to a programme are not counted as recipient payments.
- Returns include the measured amount, the transactions that contributed and a
  sentence describing the scan. A measured zero is `amount: "0"` with its scan
  scope. Do not manufacture zero from missing or unattributed records.
- Lump-sum voting uses `loadGovernanceTallies`; percentages and memberships that
  the shared tally cannot establish stay unavailable there, not recomputed here.
  Only the `GovernanceTally` fields are served; the legacy compatibility counts
  on the shared envelope are not part of this contract. The tally's source URL
  is relative to the API and points to its proposal record.
- Comparisons say `no figure from the group` when the group publishes any
  reported figure, at group or cycle level, and `group does not report` otherwise.
  Any `failed` figure anywhere in the response makes it `no-store`.

An open cycle can supply curated `reportedFigures`: `submitted_count`,
`requested_ada`, `current_step`, `current_step_ends_at`, `above_threshold_count`,
and `budget_limit_ada`. The current step must be in the cycle's own list and its
UTC ISO deadline must come from the same source and date as the step. The poll
count uses the cycle's configured threshold. Do not import sample board data into
this record or substitute a closed-cycle snapshot when opening a cycle.

## Historical evidence and source gates

`backend/src/funding-groups/data/cycle-figures-2026-11-19.json` normalizes the
corresponding `aggregates`, `offchain`, withdrawals, donation transactions, DAO
distribution transactions, and Amaru scope records in #369's retained research.
It is not a live read or a claim that all actions are indexed. ADA is converted
to exact lovelace, removing floating-point noise from the original arithmetic.
The Intersect 2025 contract partition is checked against the enacted withdrawal
total before any payment figures are published. The original manually matched
contract labels and action IDs remain in the research; they are not treated as
an Intersect-confirmed mapping.

- Sundae's Treasury Admin Portal remains the candidate vendor source. Its public
  dashboard and general site terms did not establish a supported third-party API
  access policy, quotas or upkeep commitment. The product site linked an
  advertised source repository that returned HTTP 404 to the GitHub API. No
  GraphQL runtime dependency was added. `VendorContractReader` is the replacement
  boundary; the current reader serves date-stamped historical evidence only.
- Intersect 2026 uses stablecoin as well as ADA milestones. An incomplete ADA
  partition is not substituted for the full distribution. The known donations
  cannot be attributed to that cycle and its cycle-level return remains not
  imported. Spec 09 section 6.2 proposes an exception (#567), pending spec-owner
  approval. The always-numeric acceptance requirement remains unresolved; the
  current implementation publishes no cycle amount without bounded, attributable
  chain evidence.
- Five cycles remain deferred by the funding registry pending source-backed dates.
  Their figures are tested on explicit fixtures but the public route cannot bypass
  the registry or publish a deferred cycle. Live open-cycle feeds, additional
  through-step counts and an operational vendor source remain follow-up gates.

## Checks

From `backend/`: `pnpm test src/funding-groups/cycle-summary.spec.ts --maxWorkers=1`.
The suite boots the funding module and sends HTTP requests using curated fixtures
and replaceable tally/contract sources. It verifies the three card sets, unknown
scope, cache policy, exact amounts, chart omission and source-state handling.
No deployment is required to exercise these contracts. Release's `app-preview`
and `production` jobs are manual and were not run; remote CI was not checked.
