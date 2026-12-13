import type {
  NetworkSentimentPanel,
  NetworkSentimentTotals,
  PoolSentimentPanel,
  PoolSentimentTotals,
} from './action-sentiment.contract';
import type { Choice } from './drep-queue.contract';
import type {
  SentimentEpochCounts,
  SentimentTotals,
} from './sentiment-panel.contract';
import { projectSentimentTotals } from './sentiment-panel';

function project(
  totals: SentimentTotals,
  history: readonly SentimentEpochCounts[],
  onChainVote: Choice | null,
) {
  const { flags, ...panel } = projectSentimentTotals(
    totals,
    history,
    onChainVote,
  );
  const { differs, ...generalFlags } = flags;
  return {
    ...panel,
    measuredAmong: panel.delegators,
    flags: onChainVote === null ? generalFlags : { ...generalFlags, differs },
  };
}

export function projectNetworkSentiment(
  totals: NetworkSentimentTotals,
  history: readonly SentimentEpochCounts[],
  onChainVote: Choice | null,
): NetworkSentimentPanel {
  return {
    ...project(totals, history, onChainVote),
    notCounted: {
      walletsWithoutDrep: totals.otherRespondents,
      votingBodyAnswers: totals.votingBodyAnswers,
    },
  };
}

export function projectPoolSentiment(
  totals: PoolSentimentTotals,
  history: readonly SentimentEpochCounts[],
  onChainVote: Choice | null,
): PoolSentimentPanel {
  return {
    ...project(totals, history, onChainVote),
    delegatorsWithoutDrep: totals.delegatorsWithoutDrep,
    privateNoteCount: totals.privateNoteCount,
  };
}
