import type { Choice } from './drep-queue.contract';

export type ChoiceValues<T> = Record<Choice, T>;

export interface PanelSnapshot {
  epoch: number;
  /** Canonical stake credential including key/script kind, not a payment address. */
  delegatedStake: ReadonlyMap<string, bigint>;
  /** One newest, counted Stakeholder answer per credential at this snapshot. */
  answers: ReadonlyMap<string, Choice>;
}

export interface SentimentPanelData {
  epoch: number;
  delegators: number;
  signals: number;
  counts: ChoiceValues<number>;
  stakeLovelace: ChoiceValues<string>;
  signalledLovelace: string;
  delegatedLovelace: string;
  otherRespondents: number;
  confidence: 'high' | 'medium' | 'low' | null;
  flags: {
    disagreement: { headcount: Choice; stake: Choice } | null;
    closeLeadPoints: number | null;
    differs: { vote: Choice; headcount: Choice } | null;
  };
  trend: { epoch: number; counts: ChoiceValues<number> }[];
}

export interface SentimentEpochCounts {
  epoch: number;
  counts: ChoiceValues<number>;
}

/** A summary at one verified live or completed epoch cut, not per-wallet rows. */
export interface SentimentTotals extends SentimentEpochCounts {
  delegators: number;
  delegatedLovelace: string;
  stakeLovelace: ChoiceValues<string>;
  otherRespondents: number;
}
