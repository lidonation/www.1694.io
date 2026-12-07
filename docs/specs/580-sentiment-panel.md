# DRep sentiment panel (#580)

[Spec 19 §9](ui-ux/19-voting-center.md#9-sentiment-results-and-alignment) defines the population. [Spec 20 §7](ui-ux/20-voting-center-drep.md#7-the-sentiment-panel) defines the presentation and rules. This draft does not change the DRep review route or publish a new endpoint.

## Source contract and integration gates

- Use a maintained CIP-179 reader with a readiness check. The legacy tables are not proof of freshness: the db-sync worker is being retired under [Remove chain-sync](remove-chain-sync.md). An unavailable/stale source must not look like zero signals. Keep voting independent of sentiment loading/failure.
- Supply one newest **counted** Stakeholder answer per key/script stake credential and the full DRep delegator/stake denominator from the same chain cut. Use live delegation and stake while open and a completed end-epoch cut after closure. Unknown stake is not zero. Each trend point uses its own population and answers as of that epoch (live for the current open point), in epoch order including empty epochs. Do not project current delegators backwards. Pass only earlier epochs as history; the projection appends the displayed snapshot.
- Verify newest-answer, redelegation, exact lovelace and snapshot readiness in maintained-source fixtures, including index lag and genuine zero signals. Vote comparison uses the on-chain vote, not a local draft or submitted receipt.
- Retrieve public notes by verified indexed IPFS anchor. Apply [the sealed-note integration gates](579-sealed-notes.md) before providing DRep-only text. Keep plaintext out of API/cache/storage/telemetry; unmount browser-only state on session changes, reject late results and distinguish rotation from redelegation.
- Before mounting, add session-scoped data loading, reviewed translations and notes pagination/moderation from spec 20. Run Cypress at 375, 768, 1280 and 1536 px with zero, few and many signals and verify the 600 px panel-width boundary independently of viewport width. Then smoke-test wallet and IPFS behavior on Preview.
