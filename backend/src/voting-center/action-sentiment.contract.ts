import type { Choice } from './drep-queue.contract';
import type {
  SentimentTotals,
  SentimentPanelData,
} from './sentiment-panel.contract';

export interface NetworkSentimentTotals extends SentimentTotals {
  votingBodyAnswers: number;
}

export interface PoolSentimentTotals extends SentimentTotals {
  delegatorsWithoutDrep: number;
  privateNoteCount: number;
}

type ActionSentimentPanel = Omit<SentimentPanelData, 'flags'> & {
  measuredAmong: number;
  flags: Omit<SentimentPanelData['flags'], 'differs'> & {
    differs?: { vote: Choice; headcount: Choice } | null;
  };
};

export type NetworkSentimentPanel = ActionSentimentPanel & {
  notCounted: { walletsWithoutDrep: number; votingBodyAnswers: number };
};

export type PoolSentimentPanel = ActionSentimentPanel & {
  delegatorsWithoutDrep: number;
  privateNoteCount: number;
};

export interface SentimentDelegation {
  pool: string | null;
  /** True only for a real DRep (not either automatic delegation option). */
  delegatedToDrep: boolean;
  lovelace: bigint;
}

export interface SentimentAnswer {
  choice: Choice;
  hasPrivateNote: boolean;
}

/** A complete action cut, including delegates who have never responded. */
export interface ActionSentimentCut {
  epoch: number;
  /** Key/script kind is part of the credential key in both maps. */
  delegations: ReadonlyMap<string, SentimentDelegation>;
  /** Newest valid Stakeholder choice per credential, across matching surveys. */
  stakeholderAnswers: ReadonlyMap<string, SentimentAnswer>;
  votingBodyAnswers: number;
}
