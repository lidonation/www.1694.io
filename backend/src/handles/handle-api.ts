import type { VerifiedHandle } from './handle-cache';

export type CheckedHandle = VerifiedHandle & { checkedAt: string };
export type HandleBatch = {
  results: Record<string, CheckedHandle | null>;
  pending: string[];
};
export type ResolvedHandle = CheckedHandle & {
  holder: string;
  holderType: 'wallet' | 'enterprise' | 'script';
  drepId?: string;
};
