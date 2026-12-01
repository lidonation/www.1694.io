# Preview governance reconciliation (#466)

Started 2026-12-01T16:37:23Z. Target `release/2.0.0`.

## Contract and scope

This is evidence-only verification, not application implementation. Use the existing
`1694-337-evidence/1` recorder contract unchanged. Mainnet is #467; fixes are not
part of #466. The retained [HTML worksheet](../verification/466-preview/466-preview-reconciliation.html)
is the readable handoff. The [native recorder export](../verification/466-preview/1694-466-evidence.json)
and [normalized observations](../verification/466-preview/observations.json) are its evidence.
The recorder exports all 64 parent cells; only seven Preview cells belong to this
run. Do not overwrite another ticket's results with the outside-scope defaults.

## Requirements and result

| Requirement | Check | Result |
| --- | --- | --- |
| R1 | VOT-2: five DRep cases, cast/missed rows, totals and registration boundary | Blocked: cast sets match at 43/0/0/0/1; eligibility/totals unavailable |
| R2 | TAL-1: every type, security parameter, bootstrap, open/final, three sources | Blocked: body rows match; site ratios and committee state unavailable |
| R3 | TAL-2: stable closed figures after 24 hours despite delegation change | Blocked: first capture only; numeric ratios unavailable |
| R4 | TAL-3: named dated ledger review, including expiry/drop, or still-open release note | Review still open; release note records that status |
| R5 | IMP-1: changed-delegation per-row chain attribution and vote dates | Blocked: no complete periods or confirmed changed-delegation fixture |
| R6 | IMP-2: filtered type/treasury hand counts and every boundary case | Blocked: aggregates unavailable; no numeric hand count |
| R7 | LNK-1: 8 kinds by 3 explorers, final URL and title | Failed/incomplete: recent DRep absent on Cexplorer, Cardanoscan challenge and wallet registration gate |

## Provenance and sources

Checkout `a50227777a6b31453836a8575f53cfb94caac3ff`; GitLab Preview deployment
15435 reports `5de57c5cd8e934902fecc94c20d160a6de390358`, job 259279. The inspected
page does not independently attest a SHA. These are not interchangeable build
identities; deployment metadata is the recorder's Preview SHA with that limitation.
No claim is made about independently attested running frontend/backend images.

Applicable sources: #466 body and notes; directly linked issue/prerequisite material
#337, #320, #322, #331, #333, #455, #456, #457, #464 and #467; the #337 design and
matrix downloaded through GitLab's authenticated upload API; current specs 04
section 15.5 and 07 sections 7.2/16.4; #320/#322 implementation records;
README, CONTRIBUTING, AGENTS, CLAUDE, external URL builder/config, and CI.
The referenced `.claude` constitution/spec directory is absent; the tracked
verification design supplies the spec. Bounded project discovery found no
external applicable `.spec`. No unrelated active checkout was changed.

Question-window defaults: documented Preview site, `release/2.0.0`, no runtime
fixes, governance review still open when no reviewer is supplied. No answer was
received during the window. No future reread or automatic timer was promised.

## Repeatable method

1. Establish deployment SHA from GitLab environment 16 and independently attest the
   site/build before an acceptance pass. Do not deploy or retry CI for this record.
2. Fetch `GET /dreps/{id}/gov-actions-votes?perPage=100&page=1` from Preview API
   for each retained sample. Compare every cast action ID, choice, vote transaction
   and vote date with GovTool `GET /api/drep/getVotes/{id}`. Paginate if needed.
   Never infer eligible-missed rows or totals when registration is unavailable.
3. For each retained action, fetch Preview API `GET /proposals/{gov_action_id}`,
   GovTool `GET /api/governance-actions/{tx_hash}?index={index}` and render
   AdaStat `/governances/{tx_hash}{two_digit_index_hex}`. Compare applicable
   bodies first; record missing numeric fields instead of substituting zeroes.
4. Capture a closed numeric tally with UTC and chain epoch. At least 24 hours
   later capture it again, including proof delegation changed. This run's first
   response timestamp is its file-write time, explicitly identified in JSON.
5. Reconstruct a changed-delegation address from authoritative chain certificates
   before comparing Impact. Current Koios `account_info` is not history. The
   attempted history route was unsupported and provides no negative evidence.
6. Exercise each destination under each real Preferences choice and retain URL,
   title and content. This run's 24-cell table is direct navigation with 14 unique
   URLs; common governance URLs reuse one visit, and UI selection remains unrun.
   A 200 response with a not-found body is not a successful destination.
7. Open the original recorder in Chromium, fill build/tester and owned status/reason
   fields, then press **Build evidence JSON**. Do not hand-author an invented schema.
8. Check the package with `python3 docs/verification/466-preview/check.py`.
   This validates packaging only, never acceptance of the live checks.

## Review, checks and release notes

Four evidence-package tests pass. A missing-owned-cell mutation is rejected, and so
are an outside-scope cell turned into a pass, a dropped recorder cell, a truncated
vote page and a one-sided cast difference.
The initial checker also detected five missing reused link cells before delivery;
the retained matrix has all 24 unique kind/explorer pairs. The original HTML
recorder was used to export all 64 cells, without modifying its code.
The self-contained HTML passes the house checker at desktop dark/light and
390px phone width. Semantic tables use named, keyboard-scrollable regions;
long IDs wrap and embedded captures have bounded width. No external resources load.

Application package tests/lint/type/build were not run: no runtime/package file
is changed. GitNexus cannot inspect this isolated clone (worktree mismatch);
there are no existing runtime symbol edits. Direct full-diff review supplements
that unavailable graph check. OCR coverage is recorded in the MR.

Remote MR CI is not checked. The environment response incidentally showed old
pipeline 39902 failed and deployment job 259279 succeeded; neither is evidence
about this MR. No manual jobs were triggered. `app-preview`, `production` and
`weblate_screenshots` remain human-triggered existing jobs. No deployment job is
needed for this evidence-only MR.

Release note: **Governance review still open**, including at-ratification,
expiry/drop and automatic-option rules. Live numeric tally and Impact
reconciliation, closed-action stability, complete handoff acceptance and page
SHA attestation are unverified. Keep #466 open and the MR Draft.

No new issues were filed: the ticket-writing workflow requires explicit approval
of a new draft. The HTML retains an explorer-coverage investigation draft; known
source gaps remain with #319/#440/#441/#442/#455/#456 and wallet setup #464.
Native Development association is not assumed from the branch name or Refs;
only a non-closing reference is requested. No auto-close keywords are used.

Time not logged: documentation-only verification, not a new feature. No separate
inline-review entry. No runtime version bump, migration, secret or ops change.
