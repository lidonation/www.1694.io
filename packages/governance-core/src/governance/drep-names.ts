import type { DRepSearchHit } from './gateway-governance-search';

/** A DRep the gateway's search index cannot name, and what a search filters and sorts on. */
export type RecoveredDrepName = {
  hit: DRepSearchHit;
  /** Folded, for matching only. */
  name: string;
  /** Voting power in lovelace. */
  amount: string;
  /** The on-chain document hash the name was read for. */
  anchorHash: string;
};

/** Chain cache key. The queue writes the list (#815); the API searches it. */
export const DREP_NAMES_KEY = 'drep-names:v1';
/** Keeps search working through a day without the queue. */
export const DREP_NAMES_TTL_SECONDS = 24 * 60 * 60;

/** Case and accents do not matter in a name search. */
export const foldDrepName = (text: string) =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
