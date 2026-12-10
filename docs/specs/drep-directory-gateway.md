# Gateway-backed DRep directory

Target: `release/2.0.0`. This extends the [directory provenance contract](drep-list-provenance.md).

- **R1.** With `CARDANO_NETWORK` set to `preview` or `mainnet`, list requests read one numbered page under the [pinned directory contract](drep-directory-pinned-gateway.md); the app never walks the whole directory. Text search uses [native governance search](gateway-governance-search.md). Without a supported network, both list and search return 503 before reading the gateway or database.
- **R2.** The app never falls back to the full `GET /api/v0/governance/dreps` list or to indexed directory membership. App-owned claim data and live stake remain local enrichments. A gateway amount is voting power, not live stake. Typed credential aliases keep key and script credentials separate, and the newest stored balance per delegating address wins.
- **R3.** DRep profile reads keep using individual compatibility endpoints. Removing the v0 list reader does not remove these reads or change the standalone figures contract.

## Verification

- Assert a 503 with no gateway or database calls for both list and search when the pinned network is missing.
- Check numbered-page membership and provenance, native search without a pinned capture, and app claim and live-stake joins across aliases.
- Keep the Blockfrost profile transport, module wiring and request-budget regressions.
