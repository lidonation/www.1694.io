# Voting Center localization (#596)

## Catalogue scope

English is the source. The five translated catalogues carry the same 413
`votingCenter` messages, including the 35 `votingCenter.reply` messages for
DRep replies and the delegator record. The reply strings are drafts. No
existing translations, glossary entries or catalogue baselines changed.

## Native review

After the catalogue changes land on `release/2.0.0`, confirm the drafts have
synced to [Weblate's Interface component](https://translate.2lovelaces.com/projects/1694-io/interface/).
Follow the [reviewer guide](../translating.md#becoming-a-reviewer) and use the
Context field to find the `votingCenter.*` keys and the shared copy listed
below. Darlington coordinates reviewers; the
[reviewer register](../../frontend/scripts/weblate/reviewers.json) is the
source for assignments. Use Weblate's approval history to record who reviewed
the copy and when. If source review is disabled, record the English wording
check separately rather than marking it approved in Weblate. Corrections
return through Weblate's merge request.

| Language | State |
| --- | --- |
| English | Pending source wording check; source approval is disabled |
| German | Pending native review |
| Japanese | Pending native review |
| Swahili | Pending native review |
| Simplified Chinese | Pending native review |
| Vietnamese | Pending native review |

## Priority copy

- **Delegator signal before signing.** [The signal build](577-delegator-signal.md)
  adds the encoder but not the signing screen. When that screen lands, check its
  warning and dismissal copy in all six languages: both the choice and stake
  credential stay public permanently, even if a later signal supersedes the
  choice. The note can be private; the choice cannot. The existing
  `votingCenter.vote.public` is a different warning about a DRep's vote, and
  does not stand in for the signal warning. Review the vote warning now and the signal warning when it lands.
- **Fees and donation.** Check `votingFees.*`, the fee and donation strings in
  `votingCenter.vote`, `votingCenter.batch.payment`, `votingCenter.batch.fee`
  and `votingCenter.match.certificate`. Confirm who pays, what happens when
  sponsorship runs out or is unavailable, that a donation is optional and
  separate from the network fee, and that the minimum is 2 ADA with up to six
  decimal places. Preserve the difference between an estimate and the fee shown
  by the wallet before signing.
- **DRep replies.** In `votingCenter.reply.privacy` and `.removeConfirm`, keep
  the reply distinct from public on-chain content: only current delegators can
  read it, it is stored off chain, and removal cannot be undone. In `.context`,
  the leading choice is by headcount, not stake. Keep the ICU names and the
  numeric placeholders intact.

Catalogue checks cover key parity, English-copy and glossary rules, and ICU
arguments. They do not replace any of these human checks.
