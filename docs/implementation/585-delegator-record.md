# Delegator record (#585)

The locale-prefixed `/voting-center/record` route reads `GET /voting-center/record` using the delegator governance cookie. It does not publish an answer, cast a vote, or change delegation. The endpoint does not accept a stake identity from the caller. It returns `Cache-Control: no-store`; a DRep session cannot read the record.

## Attribution

- Use the latest counted Yes/No/Abstain answer by chain position among valid action-linked, pinned or platform survey definitions. Invalid or cancelled surveys are excluded. This retains a valid historical answer if the action's assignment changed.
- Attribute one row per action to the latest valid DRep vote cast inside a real delegation period. Same-epoch switches are resolved by slot and transaction index. A repeated delegation to the same DRep continues its period; a deregistration or an automatic option ends it. A recast before or after a period does not replace a vote within it. Without a qualifying vote, use the answer's period; closed and live actions are counted separately. Answers with no corresponding real DRep period do not enter the record.
- The current card and earlier period lines show the numerator and denominator with each percentage; the denominator is matched plus did not match. Abstain is a vote, not missing data. No comparison shows no percentage.

## Release dependencies

This Draft uses the existing CIP-179 and action-survey read model for fixture verification. The worker that populated it was removed by `fd8a5d05`; the chain-sync migration plan requires a maintained gateway replacement for these reads. Do not deploy the Draft or restore an obsolete writer to activate it. The record returns unavailable for a missing, rolled-back or stale index cursor, or when the verified read-only history source is unavailable. The rationale link also needs the frontend's configured IPFS gateway.

Before marking ready, point the answer/action reader at the maintained source, then verify on Preview with one wallet that changed DReps, an Abstain pair, a closed non-vote and a live pending vote. Check signed-out, nondelegated, DRep-session and backend-unavailable states. Check the filter, pagination, rationale links and keyboard navigation at 375, 768, 1280 and 1536 px in both themes and verify the draft translations.
