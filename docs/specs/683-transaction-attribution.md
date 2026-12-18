# Transaction attribution (#683)

## Decision and acceptance tests

1. Label `1694` stays untouched: the [CIP-10 registry](https://github.com/cardano-foundation/CIPs/blob/master/CIP-0010/registry.json) lists it as shared Voltaire governance metadata, and the [rankings guide](https://cardano.org/docs/get-involved/tx-rankings/) counts it as Voltaire Governance.
2. 1694.io has its own label, `16940`, registered in CIP-10 ([cardano-foundation/CIPs#1365](https://github.com/cardano-foundation/CIPs/pull/1365)) and mapped with `metadataLabel: 16940` on the cardano.org listing ([cardano-foundation/cardano-org#1074](https://github.com/cardano-foundation/cardano-org/pull/1074)). The leaderboard matches by label alone, so it replaces the earlier CIP-20 `674` message, which was never added to the CIP-20 allowlist.
3. App-owned builders add `{"16940":{"app":"1694.io","v":1}}` once, before balancing. Label, payload and the network rule live in `backend/src/common/transaction-attribution.contract.ts`, shared by Mesh and CSL. Never user-derived data. Other labels (including CIP-179 label 17 and any user `674` message) are preserved; an existing `16940` value is never overwritten. Test signed auxiliary hash, fees, change, witness assembly and batch sizing.
4. Mesh owns DRep registration, retirement and governance certificates/votes. CSL owns fee-funded single, batch and role votes, native team votes and survey definitions. Do not rewrite wallet-supplied or uploaded CBOR, expired login or claim proofs, or add signing prompts.
5. Networks: Preview always tags (frontend `NEXT_PUBLIC_NETWORK_MODE=preview` with `NEXT_PUBLIC_NETWORK_ID=0`; backend `CARDANO_NETWORK=preview`). Mainnet tags only when the deployment opts in with exactly `true` on both `TRANSACTION_ATTRIBUTION_MAINNET` (backend) and `NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET` (frontend). The transaction's own network id must match. Generic testnet never tags.

## Release gate

Verify the tag on a confirmed Preview transaction from each builder family. Then, to enable Mainnet, set both keys to `true` in the production env files and restart. No rebuild: `build_frontend` always adds the `__NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET__` token to the build template, and the frontend entrypoint defaults it to `false` when a deployment leaves it unset. Preview cannot rank. After rollout inspect a naturally occurring confirmed Mainnet transaction and its epoch, then check the [leaderboard](https://cardano.org/apps/leaderboard/) at the first refresh covering that completed epoch. Never generate activity for rankings.
