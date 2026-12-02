# Governance action record (#414)

Base and target: `release/2.0.0`. Contract: `backend/src/governance-actions/governance-action-record.types.ts`.

| Requirement | Contract |
| --- | --- |
| R1 Identity and routing | `GET /governance-actions/:id` accepts a CIP-129 ID, `<tx hash>%23<index>`, or a bare transaction hash (index zero). `id` is always the canonical CIP-129 ID. Missing or invalid identifiers are 404; a failed read is not. Legacy `/proposals` is unchanged. |
| R2 Head and lifecycle | List type, status, submission and freshness rules apply. Reached steps have their observed epoch and available date. Unreached steps are null. Separate voting deadline, epochs left, and next-boundary enactment expectation are predictions, not events. A dropped action has no separate voting-close step. |
| R3 Tally and votes cast | The same on-chain tally as other readers, plus votes cast per eligible body and a committee non-voter count from the seated snapshot when available. A missing registry is not an empty committee. |
| R4 Treasury | Treasury only. Exact on-chain awarded lovelace and recipients/script flags. Distribution, contract and scoped return evidence come from published proposal records. Stablecoin progress comes from actual milestone rows. Unattributed or unknown figures are not zero. |
| R5 Origin | Reverse lookup via curated action/cycle identity. Carried proposals have their own off-chain decision, never combined with the on-chain tally. Mandates preview at most four funded records, in snapshot order, and report the count. Unknown origin is explicit. |
| R6 Anchor and deposit | The stored anchor state, address, hash and readable abstract, without raw metadata/errors. Deposit state is an expectation from indexed lifecycle, not a refund receipt. Entity is null until #364. |
| R7 Freshness | The same last successful sync and stale boundary (>2 epochs behind) as the list. Unavailable provenance yields null, not fresh. |

Scope: backend only. The ticket, its dependencies #320/#369/#372/#412/#413 and the merged UI spec 14 §§3, 5, 11 govern this work. The project’s hidden `.claude/docs` constitution/template and `.spec` materials are absent; neighboring worktrees are not sources of requirements. No new migration, seed format, sync job, external HTTP reader, browser merge, or frontend page.

The existing sync deliberately discards mismatched anchor data; the record can report the mismatch but cannot reconstruct the text. The index does not track deposit credits. The release also has no live stablecoin milestone importer; if no source-dated milestones have been imported the record cannot return a count. These are source limits, not fabricated values. Anchor URLs and text retain their published form; clients must treat them as untrusted external links and content.

- The voting deadline includes the remaining current epoch. Terminal dates use stored starts or the elapsed deadline's stored end, never a fixed epoch duration. A recorded ratification expects enactment at the next boundary without claiming that it happened.
- The committee non-voter count is opt-in and uses the tally calculator's eligible seats and recognized vote aliases, not the number of raw votes subtracted from the seating total. When seats are known, the committee's votes cast are seated counts too, so Yes, No, Abstain and did-not-vote add up to the seats; a vote from a key outside the seated snapshot is not counted. Existing tally consumers keep the same response shape.
- A mandate preview counts established awards in curated snapshot order, not rejected proposals. If the snapshot is missing the count is null. A carried proposal's final decision exposes only aggregate percentages and capture time for the exact group, cycle, and proposal. The decision never carries individual responders or withdrawn votes.
- Enactment supplies the awarded lovelace total. Before enactment, or when the action expired or was dropped, awarded is a chain zero and distributed and returned are null, because nothing was withdrawn (spec 14 §5.5). Financial snapshots are displayed per action only when associated with one carried proposal; a shared or missing total is not added, estimated, or shown as zero. A verified zero return retains its scan scope.

## Verification and rollout

`backend/test/governance-actions.e2e-spec.ts` exercises R1–R7 on the Nest router and migrated PostgreSQL tables. The chain epoch/parameter reader uses fixtures; no live network, deployment, browser acceptance, or remote CI is implied. Tests cover the five lifecycle statuses, elapsed expiry, date and freshness boundaries, alternative IDs, missing vs failed reads, trust states, canonical tally consumers, committee voter aliases, curated origins, aggregate-only off-chain decisions, exact amounts, evidenced zero, and stablecoin milestones. Test processes use at most six workers. Baseline-only verification fixes retain upload authorization and queue dashboard coverage and account for the two missing browser shard timing entries using the existing median.

No new migration or configuration is needed. Preview deployment and a smoke read from its indexed data are manual after merge; production is a separate promotion. Existing index backfill and source availability govern the completeness of records.
