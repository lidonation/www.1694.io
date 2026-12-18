# Transaction attribution (#683)

## Decision and acceptance tests

1. The [CIP-10 registry](https://github.com/cardano-foundation/CIPs/blob/master/CIP-0010/registry.json) describes 1694 as additional Voltaire governance metadata in a separate transaction. No exclusive app namespace or supported app discriminator is specified. The [rankings guide](https://cardano.org/docs/get-involved/tx-rankings/) counts this numeric label as Voltaire Governance, not a payload match. Leave it untouched. These builders have no common app-owned Plutus validator; user team scripts are not app identifiers.
2. Use guide path 3: on explicit Preview with testnet addresses only, emit `{"674":{"msg":["Built with 1694.io"]}}` once before balancing. Preserve other labels (including CIP-179 label 17), append to existing message lists without altering prior strings and leave incompatible payloads alone. No user-derived fields. Test the 64 UTF-8 byte limit, signed auxiliary hash, fees, change, witness assembly and batch sizing.
3. Mesh owns DRep registration, retirement and governance certificates/votes. CSL owns fee-funded single, batch and role votes, native team votes and survey definitions. Do not rewrite wallet-supplied or uploaded CBOR, expired login or claim proofs, or add signing prompts. Frontend requires NEXT_PUBLIC_NETWORK_MODE=preview and NEXT_PUBLIC_NETWORK_ID=0; backend requires CARDANO_NETWORK=preview. Generic testnet is ambiguous.
4. Maintainer draft for [data/cip20_apps.json](https://github.com/cardano-foundation/tx-leaderboard-script/blob/main/data/cip20_apps.json):

```json
{"label":"1694.io","displayName":"1694.io","match":["Built with 1694.io"],"matchType":"substring"}
```

Set `statsLabel: '1694.io'` on the existing cardano.org `src/data/apps.js` listing, not `metadataLabel: 1694`. Case-insensitive literal substring permits other message lines; it is attribution, not proof of origin. Reject unrelated 674 messages, absent messages and governance-only metadata.

## Release gate

A Lido Nation maintainer should verify the tag on a confirmed Preview transaction, check for allowlist collisions, submit the draft and coordinate approval before a separate Mainnet enablement change. Preview cannot rank. After rollout inspect a naturally occurring confirmed Mainnet transaction and its epoch, then check `appStats` in `src/data/tx-stats.json` and the [leaderboard](https://cardano.org/apps/leaderboard/) at the first refresh covering that completed epoch. Never generate activity for rankings.
