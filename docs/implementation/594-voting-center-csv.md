# Voting Center CSV exports (#594)

[Spec 23, §6](../specs/ui-ux/23-voting-center-moderation-notices-checklist-export.md)
sets the three CSV formats. `record-csv.contract.ts` accepts only projected export
rows; `record-csv.ts` writes an explicit column allowlist. It takes an ordered
snapshot from its caller, preserves decisions as supplied, and never reads note
content. Visible notes can emit a bare IPFS anchor; hidden notes omit it.

## Remaining integration

- **Your answers:** the record reads the gateway's `surveys/responses` route
  through `delegator-signals.ts` ([gateway-action-surveys](../specs/gateway-action-surveys.md) R6). The queue writer was retired in `fd8a5d05`. The record
  view also collapses answers to one per action, so it cannot produce this file.
  The replacement needs a maintained viewer-scoped response history, including
  replaced answers, matched survey assignments and delegation at response time.
- **DRep votes:** use vote transaction history, not only the current vote per
  action. Bind DRep and answer history to the signed-in delegator, and compute
  match within the delegation period. Include the anchor hash and its checked
  state. Do not cache either private record file in a shared cache.
- **Survey responses:** the gateway route introduced in infrastructure !479
  gives per-survey proofs, decisions and chain positions. It does not include
  response time, stakeholder stake/epoch or delegation snapshots. It also does
  not know app moderation outcomes. Source these fields before exporting; do
  not read the retired application index or send guessed values. Map the
  [index reasons](../specs/574-cip179-survey-index.md#decisions-per-response) to
  spec 23 §6.3: `after_end_epoch` → `after_end`, `role_not_eligible` →
  `role_not_allowed`, `role_lost_at_end_epoch` → `role_lost_at_end`, and the
  answer-shape codes (`answer_shape_mismatch` through `missing_required`) →
  `invalid_answer`. `malformed` and `unsupported_version` have no export code
  yet and need a §6.3 decision before export. A Preview
  comparison requires governance metadata backfill (lidonation/lidonation#920).
- **Delivery:** before serving a survey attachment, build a complete file from
  one verified chain snapshot. Reuse it until the source revision changes,
  including rollback, cancellation and end-epoch decisions, and invalidate on
  note moderation changes. Stream the verified artifact; do not send a partial
  attachment as a successful download after a source error. Use the existing
  public rate limit and keep the two record downloads session-bound.
- **UI:** add the Your record card and action review control only when the
  endpoints are backed by the authoritative sources; cover the normal, pending,
  empty, error and signed-out states from spec 23.
