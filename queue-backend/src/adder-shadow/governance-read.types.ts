/** Optional experiment, never a live application contract. Amounts and positions stay decimal text. */
export interface GovernanceReadPoint {
  seq: string;
  slot: string | null;
  blockHash: string | null;
  observedAt: string;
}
export interface GovernanceAnswers {
  directory: Record<string, unknown>[];
  proposalVotes: Record<string, unknown>[];
  delegationHistory: Record<string, unknown>[];
}
export interface GovernanceGeneration {
  point: GovernanceReadPoint;
  answers: GovernanceAnswers;
}
export interface GovernanceReadParameters {
  slot: number;
  stakeCredential: string;
  search: string;
  limit: number;
}
