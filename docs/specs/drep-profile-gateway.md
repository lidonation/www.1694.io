# Gateway-backed DRep profile overview

Target: `release/2.0.0`. Scope: `/[locale]/dreps/[drepid]` and the public identity/metadata read shared by its tab frame. Keep the frontend, public response shape, wallet/claim flows and tab-specific data contracts unchanged.

- **R1.** When the Cardano gateway is configured and `DREP_PROFILE_GATEWAY` is unset or `true`, prefer the gateway's `/api/v0/governance/dreps/{id}` and `/metadata` reads for identity, script type, registration state, voting power and CIP-119 content. Validate the returned credential (including key versus script) and amount. Legacy aliases address the same credential; the two automatic options remain separate and do not request metadata. Do not attach the indexed epoch to a gateway amount; the v0 detail does not attest its power snapshot epoch.
- **R2.** Preserve the existing public indexed fallback, claims, live stake and counts. A gateway outage or malformed response must not make an indexed profile disappear. For an unindexed profile, valid gateway identity can stand alone, while an authoritative detail 404 is not found and temporary failures return 503. Never calculate live stake from the gateway's epoch-snapshot delegator amounts, even when the profile flag is off. Without the gateway, preserve the existing legacy behavior.
- **R3.** Prefer the gateway anchor and content when available. Distinguish no anchor (404 on the gateway metadata read with no known indexed anchor), malformed content (422 on the metadata endpoint) and temporary failure (503 when there is no usable indexed copy). A compatibility 404 cannot erase a known indexed anchor. If the gateway names a different anchor, never display the old content against it. An optional metadata failure must not hide a valid DRep. Reuse bounded, credential-keyed gateway reads across SSR and metadata requests, with a shared 2.5-second HTTP deadline, at most four concurrent loads, and at most 300 new profile loads per backend instance per UTC hour. No credentials in the frontend.

- **R4.** Keep the deployment check green. The frontend Deployment takes no explicit env entries; the chart-owned Treasury turnout flag arrives through its analytics ConfigMap via `envFrom` (#601). No chart or deployment change.

## Scope and rollout

The history card already uses the [gateway history endpoint](gateway-drep-voting-power-history.md); connected-wallet delegation already checks the gateway account route. Leave the app's aggregate/profile metrics and participation on their current sources. The gateway vote-record totals are not a drop-in replacement for the profile's current registration/closing-epoch contract. A consistent voting-power snapshot epoch and network totals are part of the gateway follow-up in infrastructure #79; no gateway code change is required for the detail and metadata reads in this MR.

Gateway profile reads default to on when the backend has a Cardano gateway configured. Verify the `drep` and `drepMetadata` routes for the matching network before the normal `app-preview` deployment. Compare a registered, a scripted, a retired and an automatic-option profile; check metadata absence/failure and distinct live stake versus voting power. To opt out before deployment, or to roll back, set `DREP_PROFILE_GATEWAY=false` in that environment's `ENV_FILE_BACKEND` and roll the backend. Set this override on Mainnet if its gateway has not been verified. There is no database migration or indexer change.

## Test cases

- R1: authenticated detail/metadata transport; matching typed credential across aliases, scripted and automatic cases; exact decimal amount; no invented snapshot epoch.
- R2: indexed fallback; gateway-only profile and definitive versus transient misses; existing app data survives; no gateway delegator balance summation.
- R3: metadata presence, absent anchor, malformed content and hash-aware fallback; optional metadata failure leaves identity intact; bounded and coalesced reads.
- R4: run the `test_deploy_config` scripts with the CI Helm image and confirm the frontend env check rejects an additional override.
