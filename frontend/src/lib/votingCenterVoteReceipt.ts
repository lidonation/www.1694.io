import { z } from 'zod';
import { choice } from '@/services/requests/votingCenter';
import type { RationaleScope } from './votingCenterRationale.types';

const schema = z.object({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  choice,
  survey: z.boolean(),
  accepted: z.boolean(),
});
export type VoteReceipt = z.infer<typeof schema>;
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
