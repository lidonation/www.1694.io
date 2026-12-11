# Gateway vote pages for Voter Impact (#630)

Target: `release/2.0.0`. Sources: [#630][app-ticket], the earlier
[cache removal][prior], and [Gateway G8][gateway-mr]. The root `.claude`
constitution and spec directory are not present in this checkout. See also
[automatic Impact actions](457-automatic-impact-actions.md) and
[historical totals](../specs/456-impact-totals.md).

## Contract

- **R1 — Scope at the gateway.** For stake-address Impact, read
  `stake/{stake_address}/drep-votes?page=1&limit=100` when a usable DRep
  period matches the request. This returns latest cast votes scoped to the
  address's delegation periods, including the effect of stake deregistration.
  No per-DRep `votes` reads and no cache of stake-address vote results.
- **R2 — Use the gateway total to traverse the source pages.** Follow the
  numbered pages using `pagination.total`. Reject malformed or inconsistent
  pages rather than reporting partial data. Once page 1 gives the total, the
  remaining pages are read together. The live gateway does not pin reads
  across pages, so a changed tip during traversal starts the read over once
  before Impact answers 503.
- **R3 — Preserve the public Impact page.** The app still attaches certified
  period labels, applies its DRep filter, merges automatic-option rows, and
  computes distinct action summaries and the combined count before paging.
  The gateway total describes cast rows only; it is not the public total.
  A single gateway request is enough for up to 100 scoped votes; larger
  sets still need multiple requests to preserve those summaries and ordering.
- **R4 — Do not infer historical totals from latest votes.** G8 reports the
  latest vote and at most one previous revision, not the complete history
  needed at lifecycle boundaries. No new claim of complete delegation history.
- **R5 — Direct DRep Impact reads just the requested page.** The voting
  record mixes missed actions into its order and has no single filter for
  every cast choice, but each `vote=` filtered list is cast-only and in the
  record's order (vote time newest first, then action transaction hash and
  index). Direct Impact reads the three lists only as deep as
  `offset + limit`, merges them and takes the page; the total is the sum of
  the three `total_items`. The `votes` history walk and its in-memory memo are
  deleted. Same-time votes now follow the record's tie order instead of the
  action ID. An unknown DRep (`404`) has no votes; reads that disagree on the
  tip epoch, a total, the order or an action's choice answer `503`, since the
  gateway does not pin reads across requests. A page past the total is
  answered from the first read of each list. An action the action list does
  not have yet keeps the record's lifecycle fields and proposal title,
  abstract and rationale, with no metadata URL.

## Rollout

Verify G8 on Preview and mainnet (`stakeHistory` enabled). On Preview, compare
Impact for a stake address with multiple DRep delegation periods and one with
an automatic option. Check pagination, the DRep filter and the action/DRep
summaries. The reader does not fall back to per-DRep histories if G8 is missing.

For direct DRep Impact, open an active DRep's Impact on Preview and check that
the total equals the sum of the DRep's Votes tab counts filtered to Yes, No
and Abstain, that the first and a later page are newest first with no repeats
across the boundary, and that an unknown `drep1…` shows an empty Impact rather
than an error.

[app-ticket]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/630
[prior]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/1033
[gateway-mr]: https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/merge_requests/553
