import { z } from 'zod';
import type { DRepGovActionVote } from '../../types/drep-votes';
import type { ProfileDraftScope } from './profileDraft';

const TX_HASH = /^[a-f0-9]{64}$/i;
const CHOICES = ['Yes', 'No', 'Abstain'] as const;
const receiptSchema = z
  .object({
    hash: z.string().regex(TX_HASH),
    startedAt: z.number().nonnegative(),
    state: z.enum(['submitted', 'published']),
    choice: z.enum(CHOICES),
  })
  .strict();

export type RationaleChoice = (typeof CHOICES)[number];
export type RationaleBlock =
  'owner' | 'closed' | 'anchor' | 'identity' | 'choice';
export type RationaleReceipt = z.infer<typeof receiptSchema>;

export function rationaleEligibility(
  vote: DRepGovActionVote,
  owner: boolean,
): RationaleBlock | null {
  if (!owner) return 'owner';
  if (vote.status !== 'voting_open') return 'closed';
  if (vote.rationale !== null) return 'anchor';
  if (!(CHOICES as readonly string[]).includes(vote.vote)) return 'choice';
  if (
    !TX_HASH.test(vote.proposal_tx_hash ?? '') ||
    !Number.isInteger(vote.gov_action_proposal_index) ||
    vote.gov_action_proposal_index < 0 ||
    vote.gov_action_proposal_index > 65535
  )
    return 'identity';
  return null;
}

export function rationaleVoteKey(
  scope: ProfileDraftScope,
  vote: DRepGovActionVote,
) {
  return `vote-rationale:1:${JSON.stringify([scope.network, scope.stakeAddress, scope.drepId, vote.proposal_tx_hash, vote.gov_action_proposal_index])}`;
}

export function readRationaleReceipt(key: string): RationaleReceipt | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const receipt = receiptSchema.safeParse(JSON.parse(raw));
  if (!receipt.success) throw new Error('Invalid vote receipt');
  return receipt.data;
}

export function writeRationaleReceipt(
  key: string,
  receipt: RationaleReceipt | null,
) {
  // Persist the checkpoint before sending so another tab cannot resend it.
  if (receipt) localStorage.setItem(key, JSON.stringify(receipt));
  else localStorage.removeItem(key);
  window.dispatchEvent(new Event('vote-rationale'));
}
