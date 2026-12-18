# Intersect budget API fixtures

Read 2026-12-17 UTC from the public APIs. These are response projections, not replay-ready full seasons or frozen seed records. Pagination and counters are the original values and describe the upstream collection, not the size of the retained sample. Remove display names and account metadata from voter captures; only keep public DRep identifiers and fields needed for vote reconciliation.

| Fixture                 | Source request                                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2025-ballot.json`      | [2025 legacy ballot](https://intersect.ekklesia.vote/api/v0/ballots/680d1b63565577986442d123)                                                                                                             |
| `2025-proposals.json`   | [2025 proposal page, limit 2](https://intersect.ekklesia.vote/api/v0/ballots/680d1b63565577986442d123/proposals?page=1&limit=2)                                                                           |
| `2026-ballot.json`      | [2026 Hydra ballot](https://intersect.ekklesia.vote/api/v0/ballots/6a1512d782978c99456fe6de)                                                                                                              |
| `2026-proposals.json`   | [2026 proposal page, limit 2](https://intersect.ekklesia.vote/api/v0/ballots/6a1512d782978c99456fe6de/proposals?page=1&limit=2)                                                                           |
| `module-vote.json`      | [2026 module configuration](https://hydra-voting.intersectmbo.org/api/v0/votes/cardano-budget-2026)                                                                                                       |
| `module-proposals.json` | [2026 module proposal page, limit 2](https://hydra-voting.intersectmbo.org/api/v0/proposals?vote=69dfeabdc3904a3d239858da&limit=2)                                                                        |
| `voters-list.json`      | [Voter index page, limit 2](https://intersect.ekklesia.vote/api/v0/voters?page=1&limit=2)                                                                                                                 |
| `voter.json`            | [Sample public DRep voter detail](https://intersect.ekklesia.vote/api/v0/voters/drep1y204jqvq0hu4m26gsaskmaas8vju2ls30hh2s0dhpj03t9qafvuzl); first two proposal votes from each of the two budget ballots |

Across the complete read on this date, 2025 had 194 distinct proposals with `result.source: final` and no snapshot/version. 2026 had 69 proposals certified under snapshot `6a3564aba86f3df8c124c92c`, version `1`, all linking to distinct proposals in the 2026 module. The 2026 Dano Finance example reports Yes 30 / 1,556,296,991,432,197, No 33 and Abstain 27. The 2026 declared `voteOptions` omit Abstain; both the result options and the voter detail show it. Repeating the 2026 proposal request with its weak ETag yielded `304`.

## Full-season backfill fixtures (`backfill/`)

Read 2026-12-18 UTC for the #722 backfill spec. Each file is a JSON array, one compact row per line, holding every row of the collection (not a sample). Rows keep only the fields the clients validate and the readers use; long proposal text, links, Hydra evidence fields and proposer metadata other than the requested budget are dropped. The backfill spec serves these arrays through the real page sizes, so the clients still walk every page.

| Fixture                               | Source request                                                                                                                         | Rows |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `backfill/2025-ballot-proposals.json` | [2025 legacy ballot proposals](https://intersect.ekklesia.vote/api/v0/ballots/680d1b63565577986442d123/proposals?limit=100), pages 1–2 | 194  |
| `backfill/2026-ballot-proposals.json` | [2026 Hydra ballot proposals](https://intersect.ekklesia.vote/api/v0/ballots/6a1512d782978c99456fe6de/proposals?limit=100)             | 69   |
| `backfill/2026-module-proposals.json` | [2026 module proposals](https://hydra-voting.intersectmbo.org/api/v0/proposals?vote=69dfeabdc3904a3d239858da&limit=100)                | 69   |

All 194 2025 results report `source: final`, `finalizedAt: null` and no certification metadata. All 69 2026 results are certified under snapshot `6a3564aba86f3df8c124c92c`, version `1`, and the 69 ballot proposals link one-to-one to the 69 live module proposals.
