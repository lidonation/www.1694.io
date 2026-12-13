import type {
  ActionSentimentCut,
  NetworkSentimentTotals,
  PoolSentimentTotals,
} from './action-sentiment.contract';
import type { SentimentTotals } from './sentiment-panel.contract';

function tally(cut: ActionSentimentCut, pool?: string) {
  const counts = { yes: 0, no: 0, abstain: 0 };
  const stake = { yes: 0n, no: 0n, abstain: 0n };
  let delegators = 0;
  let delegatorsWithoutDrep = 0;
  let delegatedLovelace = 0n;
  let privateNoteCount = 0;
  let otherRespondents = 0;
  for (const [credential, delegation] of cut.delegations) {
    if (pool !== undefined && delegation.pool !== pool) continue;
    const answer = cut.stakeholderAnswers.get(credential);
    if (!delegation.delegatedToDrep) {
      delegatorsWithoutDrep++;
      if (answer) otherRespondents++;
      continue;
    }
    delegators++;
    delegatedLovelace += delegation.lovelace;
    if (!answer) continue;
    counts[answer.choice]++;
    stake[answer.choice] += delegation.lovelace;
    if (answer.hasPrivateNote) privateNoteCount++;
  }
  const totals: SentimentTotals = {
    epoch: cut.epoch,
    delegators,
    delegatedLovelace: delegatedLovelace.toString(),
    counts,
    stakeLovelace: {
      yes: stake.yes.toString(),
      no: stake.no.toString(),
      abstain: stake.abstain.toString(),
    },
    otherRespondents:
      pool === undefined
        ? cut.stakeholderAnswers.size - counts.yes - counts.no - counts.abstain
        : otherRespondents,
  };
  return { totals, delegatorsWithoutDrep, privateNoteCount };
}

export function tallyPoolSentiment(
  cut: ActionSentimentCut,
  pool: string,
): PoolSentimentTotals {
  const { totals, delegatorsWithoutDrep, privateNoteCount } = tally(cut, pool);
  return { ...totals, delegatorsWithoutDrep, privateNoteCount };
}

/** For index-time computation only; HTTP reads must use the stored totals. */
export function tallyNetworkSentiment(
  cut: ActionSentimentCut,
): NetworkSentimentTotals {
  return { ...tally(cut).totals, votingBodyAnswers: cut.votingBodyAnswers };
}
