# CIP-179 survey verification (#681)

**Release sign-off is incomplete.** These results do not authorize deployment or certify interoperability.

## Reproduce the automated checks

```sh
# 1694.io metadata encoder and existing gateway contract tests
pnpm --dir backend test src/action-surveys
# Use a disposable PostgreSQL 17 endpoint with CREATE DATABASE permission.
VOTING_FEE_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres \
  pnpm --dir backend test src/migrations/survey-storage.sql.spec.mts
python3 docs/specs/ui-ux/assets/26-survey-vectors/check_vectors.py --offline
# At the revision pinned in the script, in an authorized gateway checkout:
sh ci/check-survey-vectors.sh /path/to/infrastructure/helm_repo/koios-gateway/adapter/src
pnpm --dir frontend test:surveys-preview
```

The encoder and schema tests run in `test_cardano_quota`. `test_survey_vectors`
runs the independent checker on MRs; `test_survey_gateway_vectors` checks the
pinned native reader on protected `dev` pushes, not public MR pipelines. The
1694.io API delegates unweighted figures to the gateway. The native harness
checks the decoded responses, decisions, latest counted answers, cancellation
references and shared tally fields, not SQL ingestion, on-chain proof of
cancellation or governance links, or gateway decryption. The independent Python
check also covers fixture documents and governance links. No fixture was changed.

## Results — 15 December 2026

| Tool | Version / revision | Vectors or sample | Observed result |
| --- | --- | --- | --- |
| 1694.io encoder | `dev` baseline `072dd586` | Label 17 definitions, responses and cancellations in the shared fixture | Passed existing encoder suite |
| Independent checker | Spec 26 bundled `check_vectors.py` | All fixture families, offline mode | 1,173 checks passed; live Drand round-trip not part of this CI check |
| Koios gateway native reader | Exact source revision pinned in `ci/check-survey-vectors.sh` | 67 responses, 8 definition transactions, 8 cancellation transactions, 16 tallies, including pre-reveal sealed reference | Zero differences on the compared fields |
| Civitas Explorer | Not exposed by public page | None run | Public CIP-linked route redirected to `/advent/`; no fixture runner or export verified |
| DRepTalk | Not exposed by public page | None run | Surveys page reachable; no fixture runner or export verified |
| 1694.io Browser Preview | Cypress 16.3.0 / Electron 150 | Public survey at 375, 768, 1280 and 1536 px in both themes; external custom-question and cancelled references; create and link kit entry routes | 11 passed on rerun, including the signed-out `/new` and `/link` screens that previously returned 404. No submissions made. |

For external parity, capture tool/version, vector ID and expected/observed
normalized output for each fixture. For each difference, save the input and
smallest reproducible output as a finding for the CIP authors. No result or
version should be inferred from a public listing; don't change the vectors or
submit the synthetic transactions to a live chain to construct a comparison.

## Preview operator checklist

Run against a Preview build that includes the builder, link kit and signing
flow, with a Preview gateway that can read and reveal the new surveys. Verify the
network before authorizing any signature. Record the app/gateway revisions,
wallet, firmware, bridge or extension, browser/OS, device, epochs, transaction
hashes and screenshot links. Use the boards in [Spec 26 §21](../specs/ui-ux/26-survey-module.md#21-penpot-board-coverage)
for visual comparison. Save evidence without mnemonic phrases, private keys,
session data or pre-reveal plaintext.

- [ ] Create a survey with all six builder-supported question types and all five
  roles enabled. Compare builder, sign/review, publication and survey detail.
  Check a separate externally created custom (tag 0) question against the board;
  the builder intentionally cannot create it (D14).
- [ ] Answer as DRep, SPO (each of Cardano Signer and `cardano-cli`), committee,
  stakeholder and Keyholder; verify on-chain indexing, role and proof, response
  row and tally for each. Exercise both Ledger and Trezor in the actual wallet
  flow and record payment-key sign-in on each; Keyholders must self-pay.
- [ ] Change an answer using the same role and credential. Confirm both rows
  persist but only the latest eligible response counts. Review provisional/final
  tallies and the epoch-labelled weighting banner separately from CIP figures.
- [ ] Cancel a copy after at least one answer. Verify owner-only action,
  confirmation, self-pay, indexed Cancelled state, readable responses and zero
  counted answers.
- [ ] Publish a sealed copy with an end epoch that leaves time to answer before
  the round (Preview epochs last one day). Record the closing epoch and actual
  quicknet round/UTC time. Submit using Ledger/Trezor browser sessions and a
  mobile browser. Before the round verify ciphertext-only public data, no
  figures and a private copy only in the submitting browser. After the round
  check opening, indexed reveal, role re-check and final results. Record the
  public vs local displays without exposing the private answer before reveal.
- [ ] Create a linked survey with the builder; record its intended action-submit
  epoch and `gov_action_lifetime`. Before submitting the action, verify **Check
  an anchor** reports expiry **Not yet** without an action ID. Submit a Preview
  governance action in that epoch and wait for indexing. Compare the on-chain
  expiry with the survey close, confirm the action page links the survey and
  that **Check an anchor** passes with the action ID. Record refs and epochs.
- [ ] For each permitted sponsored answer, record transaction hash and actual
  on-chain fee paid by the platform; exclude self-pay, failed and duplicate
  submissions from the platform sum and account for any other platform inputs,
  outputs or refunds separately. Reconcile platform spend for the run and record
  the answer count and amount in lovelace.
