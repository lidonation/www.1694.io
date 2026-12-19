# Sync Intersect budget proposals and Ekklesia results

Draft for approval ([#714](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/714), part of [#1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/1)). Approve this contract before implementing the dependent tickets. This spec changes no runtime behavior.

## Goal and boundaries

Follow an Intersect budget season from submission and review through DRep voting and certification. Keep one off-chain record per proposal and publish an immutable copy of Ekklesia's certified results and the final captured voter records. Make the frozen record reproducible from the repo. Off-chain data is app-owned under [Remove chain sync](remove-chain-sync.md); Cardano reads continue through the gateways. No upstream writes, chain indexing, or substitution of gateway voting power for Ekklesia results.

## Requirements

### R1. A human opens a season

Only a `drep-poll` cycle may declare `upstream`: a module vote slug, a ballot ID, or both. A ballot-only source is for legacy cycles. A cycle cannot be created by sync. The catalogue seed mirrors source configuration under its existing transaction and lock. Reseeding without `proposalList` preserves the stored list; reseeding a frozen cycle preserves its closed state, list, source identity and frozen data. If a stale catalogue omits an already-discovered ballot ID, that omission does not detach it. A conflicting source ID needs review, not a silent rebind. See #715 and #723.

#### Storage and catalogue import (#715)

`budget_upstream_source` is keyed by `(group_slug, cycle_slug)` and references an existing funding cycle. `upstream` is editorial input, not part of the stored cycle JSON. Reseeding may add missing source identifiers on an unfrozen row but does not replace existing identifiers, reset sync metadata, or detach a discovered source. Omitted `proposalList` keeps the stored list; an explicit list can replace it only while unfrozen. On a frozen cycle the stored `state` and presence/value of `proposalList` win.

Proposals use the unique cycle-scoped `COALESCE(module_proposal_id, ballot_proposal_id)` key and a separate unique cycle-scoped ballot proposal key. Results reference the ballot proposal within the same cycle. Voter rows reference the cycle's ballot and ballot proposal; writers must pass `budgetDrepKey(providerDrepId)` as `drep_id`. The database rejects unprefixed voter keys and keeps voting power in an exact numeric column.

The freeze is stored in place: the source's `frozen_at` seals the proposal, result and voter rows for that cycle. In a transaction that needs both locks, lock `funding_cycles` first and `budget_upstream_source` second. Sync and freeze writers must lock the source before validating or writing their page sets; the freeze writer stamps it only after writing the final rows and closing the cycle. Triggers refuse child inserts, updates and deletes once sealed and prevent changing or deleting a sealed source. A seed replay must write a new source unfrozen, load its verified data, then seal it in the same transaction. This migration neither enables any cycle nor performs a freeze.

### R2. Read both public services

| Phase                    | API base                                       | Reads                                                                                                                                                                                          |
| ------------------------ | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Submission and review    | `https://hydra-voting.intersectmbo.org/api/v0` | `/votes/:slug` for the vote ID, phase dates, pillars and `votingUrl`; `/proposals?vote=<voteId>` and `/proposals/:id` for title, summary, status, budget, proposer, version and comment count. |
| Voting and certification | `https://intersect.ekklesia.vote/api/v0`       | `/ballots`, `/ballots/:id`, `/ballots/:id/proposals`, `/proposals/:id`, `/voters`, `/voters/:drepId` for ballot context, results and individual votes.                                         |

Do not use the obsolete `2025budget.intersectmbo.org` host. Read pages of at most 100, following `meta.hasNextPage` for the module and `pagination.totalPages` for Ekklesia. Ekklesia does not support `updatedSince`. Use a 30-second timeout, an identifying user agent and weak ETags stored with the corresponding validated resource and query (including page). A `304` reuses that validated response; without it, refetch unconditionally. Only commit new ETags with the data they describe. Share Ekklesia's limit of 30 requests per minute across proposal and voter workers, including replicas; defer on `429` or exhausted quota using provider retry headers. Validate the keys used for identity or certification before writing. See #716.

### R3. Keep identity stable through import

Scope identity by funding group, cycle and source. Before the ballot exists, use the module proposal `_id`. Attach a ballot only when its `proposalSource.externalBallotId` matches the module vote `_id`; `votingUrl` is a discovery hint, not proof. For each Hydra ballot proposal, validate that `data.upstream.apiUrl` identifies a proposal on the configured module origin and in the same vote. Attach the Ekklesia `_id` to that existing row. Database uniqueness must prevent two rows for either source ID within the cycle. Titles and hashes are not join keys. Store the provider's `contentHash` and projection metadata as provenance (BLAKE2b-256 over the provider's RFC 8785-style public projection); do not recompute the provider hash over a transformed payload. A legacy ballot has no module identity: use the Ekklesia proposal `_id`.

Reject conflicting links, duplicate IDs and ambiguous ballot discovery rather than creating duplicate or cross-season records. The module supplies live submission/review fields; Ekklesia supplies ballot content and voting results. Keep withdrawals with status and do not publish drafts. Do not equate reported budget with an on-chain award. See #715, #717 and #718.

### R4. Publish complete reads and preserve vote semantics

`queue-backend` runs `budget-upstream-sync` hourly, with one writer per cycle. The source record tracks the latest attempt, successful proposal read, error, ETags, final voter-pass status and freeze status. Publish complete validated proposal/result page sets atomically; partial reads leave the previous successful snapshot intact. Provider deferrals and errors do not advance freshness. The job updates app-owned rows, not cycle state outside freeze.

The producer stores validated provider projections as proposal `payload.module` and `payload.ballot` (either can be absent). The publisher never inserts an unlisted draft; if a public proposal becomes a draft, it preserves the identity but replaces the payload with `{ "draft": true }` and removes the public tally. Readers must exclude that marker. Withdrawn proposals keep their public projection and `withdrawn` status. A previously attached ballot proposal missing from a complete subsequent ballot read is treated as an inconsistent collection, not a deletion or a fresh snapshot.

Result `options` contains `results`, optional `resultsByGroup`, and the reported `source`. It contains the certified options only when certification metadata is present. `participation` keeps the three named participation records independently. Source `etags` stores replacement caches by logical read (`moduleVote`, `moduleProposals`, `ballotDiscovery`, `ballot`, `ballotProposals`); each cache has the full URL as key. The worker does not overwrite other producers' cache buckets. Proposal and result `read_at` changes only with a changed row; source `last_success_at` advances after every complete successful read, including a `304` replay.

Run the paced voter pass separately after proposal sync once voting starts. The voter list supplies `lastVoteAt`; the detail response supplies a top-level `votes[]` of every ballot the DRep voted in, each with `votingPower` and `proposals[]`. Other Ekklesia ballots, such as committee elections whose labels are candidate names, share that list; read and validate only the budget ballot's entry. Store vote labels and their matching ballot option IDs; voter detail returns labels, not IDs. Normalize DRep aliases with `budgetDrepKey`, keyed by ballot, DRep and proposal. Use the activity watermark for incremental reads, but do not assume it exposes removals: reconcile from successful complete voter responses and run a full voter pass after `votePeriodEnd` before freezing. Missing/failed pages neither imply vote deletion nor advance the pass marker. Never infer voter-level records from aggregate counts.

The proposal job persists the verified ballot window in `budget_upstream_source.ballot_voting` and enqueues `budget-upstream-voters`. The voter job shares the proposal client's quota and reuses validated voter-list ETags. It reads selected voter details fresh, then atomically reconciles those voters and publishes `voter_sync` under the source lock. One complete detail can prove a removed choice; absence from the global list does not. A deferred job can resume its captured prefix without publishing it.

For freeze, `voter_sync.final` carries `ballotId`, `startedAt` and the sorted `proposalIds`. The freeze writer must compare them against the ballot, closing time and full applicable proposal set in its locked transaction; the marker alone does not certify anything. Proposal sync clears the marker if the ballot window or stored proposal membership changes.

| Ekklesia variant        | Yes | No   | Abstain                                                                           |
| ----------------------- | --- | ---- | --------------------------------------------------------------------------------- |
| Legacy 2025 (`default`) | `1` | `-1` | `"abstain"`                                                                       |
| Hydra 2026 (`choice`)   | `1` | `2`  | `"abstain"` in results and voter labels; not listed in the declared `voteOptions` |

Keep exact integer voting powers in source units without floating-point rounding; preserve counts, option IDs, grouping and participation as reported, even if a provider total is not the sum of all three options. For the DRep threshold, use DRep Yes power divided by DRep Yes plus No power and apply the catalogue's `pollThreshold.comparison` before display rounding. Keep Abstain as a separate option outside the threshold. Never derive participation from option sums: preserve `ballotParticipation`, `proposalParticipation`, `participatingAbstainers` and group `totalVotes` independently where present. For the threshold, a zero or unknown denominator has no pass/fail result. If the result has group data, do not mix stake and DRep tallies. See #717, #719 and #720.

### R5. Serve off-chain records without changing on-chain facts

Serve synced rows, detail, CSV, DRep ballot history and result cards from local data. Identify them as off-chain Ekklesia records; distinguish provisional from certified and show the certification date where supplied. Use safe Markdown rendering and validated outbound links. Show a single combined row for a confirmed on-chain match, preserving the existing action link and outcome; keep unmatched rows distinct. Use a reviewed explicit mapping where identity is not proven. Title matches can suggest candidates, not establish identity by themselves (decision for #718).

List a published proposal's DRep voters from the local voter records at `GET /actions-proposals/:id/budget-ballot-voters` (either proposal key), sorted by voting power, highest first, in pages of `page` and `pageSize` (default 10, at most 50). Return each voter's vote labels, exact power string and the result's state (`certified`, `historical-final` or `live`). Encode a `hex:` key as the CIP-129 key-hash `drep1…` ID for the profile link; keep an `id:` key visible as unlinked text. Show voters as Ekklesia reports them: the certified tally stays the result and is never recounted from the voter list. DRep names are a best-effort gateway lookup; a failed lookup leaves names empty and never fails the read. A draft or unknown proposal is `404` (#782).

Report `upstream-sync` freshness from the last successful proposal read: stale after two hours while unfrozen (no successful read is not fresh), final from the frozen record. Report an unfinished or failed import as such. Once a full set is imported, `submittedNotImported` measures missing upstream rows, not unmatched on-chain actions; report off-chain-only rows separately. This reconciles the zero-missing backfill criterion in #722 with the on-chain breakdown in #718. See also #720 and #723.

### R6. Freeze only on complete certification

The automatic Hydra freeze requires a closed ballot, a nonempty complete ballot-proposal set, a validated `certifiedResults` set for every ballot proposal with `certifiedAt`, a single common nonempty `certifiedSnapshotId` and consistent `certifiedVersion`, and a complete final voter pass started after voting ends for that ballot and proposal ID set. Invalidate the pass if the set changes before freeze. Require each result's `proposalId` and `ballotId` to match its parent proposal and ballot; a common snapshot alone cannot prove this. Closed without certification, missing proposals, mixed snapshots or an incomplete voter pass leave the cycle unfrozen. Module-only proposals remain part of the frozen catalogue with their status, without invented results. Never promote provisional `results` to certified data. A frozen read uses the frozen records ahead of live rows.

In one locked transaction, store and seal the final proposals, certified option counts and powers, participation, certification provenance and captured voter records; set the cycle closed and stamp the source `frozen_at`. Parse power values losslessly and encode them as unsigned base-10 strings without leading zeros (except `0`) in both the seed and fingerprint input. Fingerprint the stable records with SHA-256 over RFC 8785 canonical JSON, with deterministic row order by identity and no local read times or surrogate keys in the fingerprint. Reject frozen row updates and deletes; repeat runs are no-ops. Check for later re-certification without modifying the frozen record, and flag it for human review. Alert on stale unfrozen sync after three hours and on detected re-certification, de-duplicated by cycle and day. Alert destination and follow-up cadence are to be settled in #723.

Gateway powers, if captured at a live close, are a separate optional comparison; missing powers do not block freeze. Do not recapture gateway powers for historical cycles or call `stageBudgetCycleClose`. See [the existing snapshot design](../implementation/373-budget-snapshots.md) and #721.

### R7. Backfill and reproduce the frozen record

2026 is eligible for the regular freeze path after successful backfill and final voter reconciliation. **2025 freezes under an explicit legacy exception, approved 2026-12-18 (#722):** Ekklesia returns `result.source: final` and `results` on all 194 proposals, but no certification metadata (`finalizedAt` is null). The default gate still refuses that shape and nothing labels these data as certified. `LEGACY_FINAL_BALLOTS` names only ballot `680d1b63565577986442d123`; it freezes when every proposal has a linked final result and the final voter pass is complete. The stored certification has `basis: legacy-final`, `source: final` and the latest result `updatedAt` Ekklesia reported, with no certification date, snapshot ID or version. Readers show it as a historical final result. Already-closed cycles are backfilled by hand with `backfill-budget-upstream`; see [the backfill runbook](../implementation/722-ekklesia-backfill.md).

After an eligible freeze, export a date-versioned seed artifact with the catalogue update and fingerprint for review. A fresh database loads identical frozen records and verifies their fingerprint; an existing identical freeze is a no-op, and a mismatch is refused. Replaying a seed never creates a new certification. Preview replay and historical spot checks precede any rollout; see #723 and #724.

## Acceptance tests for implementation tickets

| Requirement | First failing tests to write                                                                                                                                                                                                                  |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1          | Reject a source on a non-DRep-poll group; seed without a list or discovered ballot preserves both; a stale `open` catalogue cannot reopen a frozen cycle.                                                                                     |
| R2          | Page boundaries, route-scoped `304` with and without cached body, shared limiter across both jobs, retry-header deferral and unknown option rejection.                                                                                        |
| R3          | Module submission and matched Hydra import produce one row; legacy uses Ekklesia ID; conflicting links and failed page sets publish nothing.                                                                                                  |
| R4          | Changed and confirmed removed votes reconcile; failed details do not erase votes; equivalent DRep keys coalesce; Dano retains 27 Abstain and 63 DRep proposal participants, not 90; all-Abstain has no threshold result.                      |
| R5          | On-chain link survives confirmed join; an ambiguous title stays separate; unsafe detail markup is not rendered; stale and final freshness are distinct; proposal voters sort by power, encode `hex:` keys, keep unresolved `id:` keys unlinked, and a voter list that disagrees with the certified count leaves the tally unchanged.                                                                                       |
| R6          | Swapped result IDs, changed membership after the voter pass, uncertified, empty, mixed or incomplete sets block freeze; complete 2026 input freezes exact option values once, even without gateway power; re-certification never rewrites it. |
| R7          | 2025's observed legacy shape does not pass the default gate; historical 2026 has no late power capture; export/load/export is byte-identical including power `9007199254740993`; tampering is refused.                                        |

## Review decisions still open

- The next season's module slug once published, whether to switch the “Take part at Intersect” link during voting (unchanged for now), and the team alert destination. No season, link, alert or environment is changed by this spec.

[Trimmed source fixtures and capture notes](../../backend/test/fixtures/ekklesia/README.md) record the public observations used for this contract.
