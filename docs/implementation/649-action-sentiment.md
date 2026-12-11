# Action sentiment (#649)

The tally and projection are pure functions. The tally takes a verified cut
of delegation, exact stake, and the newest valid Stakeholder choice per
canonical stake credential across the action's matching surveys. The pool
preview and the network index can use the same tally rules; the HTTP network
read must use a stored summary, not call the tally over wallet rows.

## Release gates

- The app's CIP-179 writer was retired. Put materialization alongside the
  maintained gateway/index rather than reintroducing a chain mirror in the
  app. The existing gateway response listing is not a stored action aggregate.
- Publish the action's aggregate atomically with the index cut. Recompute
  affected open cuts on response, delegation or stake changes; invalidate
  affected cuts after rollback. Keep the completed survey end-epoch cut and
  earlier trend points, each with its own stake and delegation. Do not copy
  today's membership into history or let missing inputs look like zero votes.
- Wire the read to the action and selected verified role. D13 means panel
  presence follows survey existence, not pool eligibility to submit its own
  response. Compare F3 only to the selected voter's on-chain vote. The tally
  takes note visibility, not plaintext. Serve only verified public notes in
  a separate notes read if needed by #650.
- Exercise the maintained source on Preview: multiple matching surveys and
  recasts, credential role/kind, pool movement, no-DRep wallets, closed
  snapshots, stale/rolled-back cuts and network versus DRep read latency.

See [spec 25 §7.5–7.6](../specs/ui-ux/25-ballot-registration-and-voter-roles.md#75-survey-answer-and-sentiment)
and the [gateway cutover](../specs/remove-chain-sync.md).
