import { CHOICES, type Choice } from './drep-queue.contract';
import type {
  ChoiceValues,
  PanelSnapshot,
  SentimentPanelData,
} from './sentiment-panel.contract';

function countsOf(snapshot: PanelSnapshot) {
  const counts = { yes: 0, no: 0, abstain: 0 };
  for (const [credential, choice] of snapshot.answers) {
    if (snapshot.delegatedStake.has(credential)) counts[choice]++;
  }
  return counts;
}

function ranked(values: ChoiceValues<number> | ChoiceValues<bigint>) {
  return [...CHOICES].sort((a, b) =>
    values[a] === values[b] ? 0 : values[a] > values[b] ? -1 : 1,
  );
}

const confidenceThresholds = {
  high: { percent: 30, signals: 30 },
  medium: { percent: 10, signals: 10 },
} as const;
const closeLeadPoints = 5;

function confidenceOf(
  signals: number,
  delegators: number,
): SentimentPanelData['confidence'] {
  if (!signals) return null;
  for (const level of ['high', 'medium'] as const) {
    const threshold = confidenceThresholds[level];
    if (
      signals >= threshold.signals &&
      signals * 100 >= delegators * threshold.percent
    )
      return level;
  }
  return 'low';
}

export function projectSentimentPanel(
  current: PanelSnapshot,
  history: readonly PanelSnapshot[],
  vote: Choice | null,
): SentimentPanelData {
  // One trend column per epoch: history must be strictly earlier and ascending.
  let previous = -Infinity;
  for (const point of [...history, current]) {
    if (point.epoch <= previous)
      throw new RangeError(
        `Sentiment history must be ascending and before epoch ${current.epoch}`,
      );
    previous = point.epoch;
  }
  const counts = countsOf(current);
  const signals = counts.yes + counts.no + counts.abstain;
  const delegators = current.delegatedStake.size;
  const stake = { yes: 0n, no: 0n, abstain: 0n };
  let delegated = 0n;
  for (const [credential, lovelace] of current.delegatedStake) {
    delegated += lovelace;
    const choice = current.answers.get(credential);
    if (choice) stake[choice] += lovelace;
  }
  const weighted = stake.yes + stake.no + stake.abstain;
  const [headcount, runnerUp] = ranked(counts);
  const [stakeLead, stakeRunnerUp] = ranked(stake);
  const lead = counts[headcount] - counts[runnerUp];
  // Use the unrounded margin for the threshold; round only in presentation.
  const close = signals > 0 && lead * 100 < closeLeadPoints * signals;
  return {
    epoch: current.epoch,
    delegators,
    signals,
    counts,
    stakeLovelace: {
      yes: stake.yes.toString(),
      no: stake.no.toString(),
      abstain: stake.abstain.toString(),
    },
    signalledLovelace: weighted.toString(),
    delegatedLovelace: delegated.toString(),
    otherRespondents: current.answers.size - signals,
    confidence: confidenceOf(signals, delegators),
    flags: {
      disagreement:
        lead > 0 &&
        stake[stakeLead] > stake[stakeRunnerUp] &&
        headcount !== stakeLead
          ? { headcount, stake: stakeLead }
          : null,
      closeLeadPoints: close ? (lead * 100) / signals : null,
      differs:
        signals > 0 && !close && vote && vote !== headcount
          ? { vote, headcount }
          : null,
    },
    trend: signals
      ? [
          ...history.map((point) => ({
            epoch: point.epoch,
            counts: countsOf(point),
          })),
          { epoch: current.epoch, counts },
        ]
      : [],
  };
}
