import { z } from 'zod';
import { choice } from '@/services/requests/votingCenter';
import type { RationaleScope } from './votingCenterRationale.types';

const schema = z.object({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  choice,
  survey: z.boolean(),
  accepted: z.boolean(),
  signedAt: z.number().int().positive(),
  ballot: z
    .object({
      choice,
      rationale: z.object({ url: z.string(), hash: z.string() }).nullable(),
      includeSurvey: z.boolean(),
      inBallot: z.boolean(),
    })
    .optional(),
});
export type VoteReceipt = z.infer<typeof schema>;
/**
 * The fee service builds with a 300-slot (about 5 minute) TTL. Past this, plus
 * indexer lag, an unconfirmed vote can never land and the receipt is stale.
 */
export const VOTE_RECEIPT_EXPIRY_MS = 15 * 60_000;
const key = (scope: RationaleScope) =>
  `1694.votingCenter.vote.v1:${scope.network}:${scope.credential}:${scope.actionRef}`;

export function readVoteReceipt(scope: RationaleScope): VoteReceipt | null {
  try {
    const parsed = schema.safeParse(
      JSON.parse(localStorage.getItem(key(scope)) ?? 'null'),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeVoteReceipt(
  scope: RationaleScope,
  receipt: VoteReceipt | null,
) {
  try {
    if (receipt) localStorage.setItem(key(scope), JSON.stringify(receipt));
    else localStorage.removeItem(key(scope));
  } catch {
    // The open review still holds the receipt when device storage is unavailable.
  }
}
