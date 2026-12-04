/** Offline comparison contract. No imports from a running worker or provider. */
export const SEMANTICS = ['live', 'epoch-snapshot'] as const;
export type Semantics = (typeof SEMANTICS)[number];

export interface StakeObservation {
  network: 'preview';
  source: string;
  version: string;
  evidence: string;
  blockHash: string;
  slot: number;
  epoch: number;
  semantics: Semantics;
  /** ISO 8601 instant with `Z` or an explicit offset. */
  capturedAt: string;
  complete: boolean;
  /** Null is unavailable, never zero; values are exact lovelace decimal strings. */
  members: Record<string, string | null>;
}

export interface ParityResult {
  status: 'verified' | 'unverified';
  reason: string;
  totalLovelace: string | null;
}
