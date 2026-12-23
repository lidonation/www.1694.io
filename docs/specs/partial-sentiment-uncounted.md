# Uncounted answers in partial sentiment, and optional survey close estimate

Amends [#649 action sentiment](../implementation/649-action-sentiment.md) and
[gateway action surveys](gateway-action-surveys.md).

## Problem

On Mainnet an action's sentiment can read 0 / 0 / 0 while its poll holds an
answer. Sentiment counts Stakeholder answers from wallets delegated to a
registered DRep; answers from other wallets are left out. The full panel says
how many were left out, but the network-only `partial` read used on Mainnet
does not.

Separately, `GET /surveys/:tx/:index` answered 503 whenever the epoch read
behind the close estimate failed, so a readable poll could not be opened.

## Requirements

### R1. Say what a partial total leaves out

- The gateway's `partial` network object may carry `otherRespondents`
  (Stakeholders who answered without a registered DRep) and
  `votingBodyAnswers` (DRep, SPO and CC answers), as the `available` one does.
- The public read returns them as
  `notCounted: { walletsWithoutDrep, votingBodyAnswers }` only when both are
  present. A missing figure is unknown, never zero.
- The partial panel shows the full panel's "Not counted" line when
  `notCounted` is present, and nothing otherwise. The line says "not delegated
  to a registered DRep", because a wallet on an automatic option has a
  delegation but is still left out.
- A zero total that leaves out a wallet is not an empty poll, so the panel shows
  the line instead of the "No stakeholder views yet" invitation.
- What counts does not change: `drep_always_abstain`,
  `drep_always_no_confidence` and undelegated wallets stay out of the totals.

### R2. The close estimate is optional

- When the epoch read fails, survey detail answers 200 with `closes_at: null`,
  as the survey list already does. The survey page already leaves the date out.
- Survey detail and the survey list share one cached read of the current epoch.

## Test cases

1. Both figures present: `notCounted` is returned.
2. One or neither present: the response has no `notCounted`.
3. The partial panel shows the line with `notCounted` and omits it without.
4. Survey detail with a failing epoch read, for an ended and an open survey:
   200 with `closes_at: null`.
5. A zero partial total with one uncounted wallet does not show the invitation.
6. A second survey detail within a minute reuses the current epoch read.

## Rollout

The app accepts gateways with and without the new fields, so either side can
deploy first. The line appears once the Mainnet gateway serves them.
