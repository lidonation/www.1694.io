# #519: real Preview native-script credential proof

**Status: chain proof recorded; gateway check passed and 432-block Preview depth approved on 6 December 2026 (see below); #520 implements acceptance.** Four positive kinds and three negative controls are included in Preview blocks. When this proof was merged, no authenticated incumbent-gateway evidence or depth approval had been obtained. Do not equate Ogmios acceptance or Koios observations with gateway support.

Run date: 6 December 2026. `cardano-cli 11.2.3.0`, current protocol version 11.0, Preview genesis magic 2, testnet.

## Transactions

| Kind | Hash (Preview Cardanoscan) | Fee (lovelace) | Deposit change (lovelace) | Observed depth |
| --- | --- | ---: | ---: | ---: |
| setup | [7eb1d0b3ab64505739dba9a789977ef3f0e24ca8716e5a2a2e81cd56813e5eab](https://preview.cardanoscan.io/transaction/7eb1d0b3ab64505739dba9a789977ef3f0e24ca8716e5a2a2e81cd56813e5eab) | 167129 | 2000000 | 19 |
| action | [c4520f3ebae4722b06b9e1aeea1ec70953f6da6654d287e29ca535dcb1ce2899](https://preview.cardanoscan.io/transaction/c4520f3ebae4722b06b9e1aeea1ec70953f6da6654d287e29ca535dcb1ce2899) | 173993 | 1000000000 | 18 |
| withdrawal | [c32be88d5cd6e6b4d15991900d7885d7c1e81460a93d049edc9d2d6fee14bcd9](https://preview.cardanoscan.io/transaction/c32be88d5cd6e6b4d15991900d7885d7c1e81460a93d049edc9d2d6fee14bcd9) | 180945 | 0 | 17 |
| delegation | [1f69d70457ecedd81e9d7e99ad9a81ac90caeb5d800fc649976da8afa3b2fe8a](https://preview.cardanoscan.io/transaction/1f69d70457ecedd81e9d7e99ad9a81ac90caeb5d800fc649976da8afa3b2fe8a) | 181253 | 0 | 14 |
| deregistration | [4bb9800cdf810276bc1293c877950920057f58b874dee96fae2f6633b2f768ed](https://preview.cardanoscan.io/transaction/4bb9800cdf810276bc1293c877950920057f58b874dee96fae2f6633b2f768ed) | 181385 | -2000000 | 11 |
| registration | [36f7154c8f80b42a6265edab3d790b83bf1cb814509ae589dabd6057155f5ca7](https://preview.cardanoscan.io/transaction/36f7154c8f80b42a6265edab3d790b83bf1cb814509ae589dabd6057155f5ca7) | 181385 | 2000000 | 8 |
| release | [2bbb999203d2c5a3cae5fab2f8b4b08d931254cf3474c1f3bc1213d75b2c9c83](https://preview.cardanoscan.io/transaction/2bbb999203d2c5a3cae5fab2f8b4b08d931254cf3474c1f3bc1213d75b2c9c83) | 181385 | -2000000 | 6 |
| legacy-registration | [ef4b8b6656a5247f730aeb75ca6fc2185c3378d336e653a4081183c8ec777f4f](https://preview.cardanoscan.io/transaction/ef4b8b6656a5247f730aeb75ca6fc2185c3378d336e653a4081183c8ec777f4f) | 175093 | 2000000 | 5 |
| plain-payment | [05cdabf9d894b938dcae22c1845662d8279c100230d821107ed5f305c6007d83](https://preview.cardanoscan.io/transaction/05cdabf9d894b938dcae22c1845662d8279c100230d821107ed5f305c6007d83) | 174873 | 0 | 4 |
| drep-text | [2cb396ad73e4df174ec23ebff9d8efc308d939679e87794d71000cb135e06b3d](https://preview.cardanoscan.io/transaction/2cb396ad73e4df174ec23ebff9d8efc308d939679e87794d71000cb135e06b3d) | 168801 | 0 | 2 |

Governance action index: **0**. Its return address is `stake_test17qagakcjfjds9z9csj4la9cyw0w2l83ypzpumvm8vgl9m3sr5klqz`, native-script hash `3a8edb124c9b0288b884abfe970473dcaf9e240883cdb367623e5dc6`. This is a new script credential from the dedicated non-delegator wallet at derivation `1852H/1815H/0H/2/519`; no existing wallet delegation was changed. The dedicated owner pays fees. The governance deposit remains locked until action expiry/refund; the script reward registration retains a refundable 2 ADA deposit. No mainnet use or deployment.

## What was proven

- The empty, registered script reward account can withdraw exactly zero on protocol 11. Its body contains a zero-valued reward withdrawal; absence of a positive amount must not erase the operation.
- Vote delegation (always-abstain), deregistration and Conway registration with explicit deposit all require the script credential. For each of the four positive kinds, the identical transaction body failed with Ogmios **3103**, `data.failingNativeScripts` equal to the exact return script hash, when signed only by the fee payer; adding the separate native authorizer was accepted. The responses and successful full CBOR are retained.
- All four full signed transactions contain the exact `1694` three-key metadata map and required native script witness. `*.signed.json` and `*.view.json` are independent body/witness evidence, not an inference from metadata alone.
- Legacy registration (certificate tag 0) carries the same metadata and creates the same 2 ADA deposit **without requiring the script witness**. Deposit size alone is insufficient. Conway registration with explicit deposit is certificate tag 7 and does require that witness.
- The plain payment includes the same metadata **and an auxiliary native script**, yet its body has no withdrawal or credential certificate. It is not proof of reward-credential control.
- The DRep text control uses label 1694 with the same nonce as a text value, not a map; the strict shape check rejects it. A native witness without a required body operation is likewise insufficient in the recorder tests.
- Public Preview Koios `POST /api/v1/tx_info` independently confirms each accepted transaction's block, exact fee, deposit delta, metadata and applicable operation (the withdrawal or certificate names the script reward address; the plain-payment and DRep text controls do not touch it). `*.koios.json` retains responses. This is **not** the authenticated internal gateway. Cardanoscan HTML returned HTTP 403, so visual explorer verification is blocked, not claimed.

## Gateway: unsupported until observed

> **Superseded on 6 December 2026.** The authenticated internal Preview gateway was then read with the Preview-scoped project ID: it returned enough evidence for all four kinds and rejected all three negative controls, and Darlington approved 432 successor blocks for Preview. #520 builds on that; see [`../520-script-wallet-links.md`](../520-script-wallet-links.md) and spec 17 section 8.4. The text below records the state when this proof was merged.

No gateway key is granted in this proof context. The incumbent `/api/v0` gateway has not been called and **all four kinds remain unsupported for #520**. Missing evidence does not establish a link. No direct db-sync access is used.

A read-only recorder is supplied:

```sh
python3 scripts/preview-link-proof/gateway.py --output docs/implementation/519-preview-proof
```

Provide authorized `CARDANO_API_URL` and `CARDANO_API_PROJECT_ID` to that process only. The recorder verifies `/genesis` network_magic=2, then captures `GET /txs/{hash}`, `/metadata`, `/cbor`, `/withdrawals`, `/stakes`, `/delegations`, and `/blocks/{block}`. It demands full CBOR whose CLI txid matches, a required script-credential body operation, native script witness of the exact hash, exact metadata, fee and block. Missing CBOR/metadata stays unsupported. The three on-chain negative controls must remain rejected. Unit tests use **mocked**, not observed, complete gateway responses to prove fail-closed behavior; they are not a gateway readiness claim.

## Depth proposal and pending approval

**Proposed: 432 blocks**, following Preview genesis `securityParameter` k=432 as a conservative starting policy (~2.4 hours at 20s/block). This is not an absolute rollback guarantee and needs a separate mainnet policy/review. Observed depths in the table are chain observations at the recorded `observedAtTip` (tip-inclusive depth = tip height - transaction height + 1), **not Darlington approval**. `depthApproval` remains null. Neither the proposed threshold nor release readiness has been approved. Do not enable #520 on this evidence alone.

## Reproduction and safety

Requirements: `cardano-cli 11.2.3.0`, `cardano-address`, Python 3, and `cbor2` (see requirements.txt). No node socket needed: CLI constructs/signs while the authorized Preview Ogmios provider submits.

```sh
python3 -m unittest discover -s scripts/preview-link-proof -v
python3 scripts/preview-link-proof/proof.py observe --output docs/implementation/519-preview-proof
```

Observation uses public Preview Koios only and does not sign/submit. To create a **new** proof, use a fresh output directory and unused `PROOF_DERIVATION_INDEX` (default 519 is already used). Explicitly grant only `1694-preview-test-wallets` and `adalink-preview-demeter` credentials. Never copy their values into files or shell history. Run one stage at a time; each requires `--submit-preview-only`:

```sh
python3 scripts/preview-link-proof/proof.py setup --output <fresh-directory> --submit-preview-only
# Then action, withdrawal, delegation, deregistration, registration, release,
# legacy-registration, plain-payment, drep-text, in that order.
```

Each submission immediately checks live genesis magic 2/testnet plus `CARDANO_NETWORK=preview`. The derived payer address must equal the authorized dedicated Preview owner address. Deposit caps reject unexpected protocol costs. Keys exist only in a permission-restricted temporary directory and are removed after the invocation. No secrets/provider URLs are persisted. A journaled attempt is never resubmitted implicitly; investigate interrupted attempts with its precomputed hash. The missing-witness control's hash is journaled under `controlAttempts` before it is sent, so an unexpected acceptance is still traceable. A stage refuses to run unless every earlier stage was accepted. Wait for the previous accepted output to be visible before advancing; the harness refuses stale inputs or concurrent owner activity. Stage 0 uses legacy registration for setup, not an approved proof. The anchor payload is retained in `../519-anchor.json` (blake2b-256 `ee2d1d315fa6d5740b65391bdb97c41c1d0d45e7ae3667b59fdb76b9bc314d86`, identical to `action-anchor.json`). The recorded action's on-chain anchor points to the `feat/519-preview-proof` raw URL, which may require GitLab authentication and stops resolving once that branch is deleted; verify it against the retained copy. New runs point at the `main` path instead.

The recorded signed transactions are **public testnet data**, not signing keys. This evidence was recorded with an earlier revision of the harness. None of the five authorizer-removal refusals retains its `*.missing-witness.signed.json` CBOR, and setup through deregistration have no `*.reward-account-before.json`; the committed harness writes both on a new run. Those files are not claimed as captured. Successful body/witness CBOR and every refusal response remain available.

## Scope and verification

- New standalone harness and evidence only; no application acceptance, SQL, schema, CI, deployment or infrastructure changes. Spec 17 findings must accompany #520 in its own MR, as the ticket requests.
- Retained tests: non-Preview rejection; strict metadata shape/cross-purpose separation; required body operation vs witness/hash alone; recorded positive/negative CBOR, native witness hashes and ledger refusals; independent exact Koios fees/deposits/metadata and the reward-account operation; stage order refuses to continue after an unaccepted stage; mocked gateway missing-evidence and malformed-response rejection and positive/negative classification.
- Six local tests pass. No full application suite was run (no application files changed). Remote CI not checked or manually triggered.
- Project GitNexus server cannot inspect this credential-isolated scratch clone; new standalone scripts have no existing application callers. Root AGENTS/CLAUDE, spec17 section8.4, internal API spec, tickets519/520/516/464 and MR893 were read. `.claude/docs/project-constitution.md` is absent from the release checkout.
