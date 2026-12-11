import { z } from 'zod';
import type { VoterData } from '../../../types/api';
import { getPublicJson } from './getPublicJson';

const voterResponse = z.object({
  history_available: z.boolean().optional(),
  address: z.string(),
  stake_address: z.string(),
  total_stake: z.number().nullable(),
  drep_id: z.string().nullable(),
  current_delegation: z.object({
    kind: z.enum(['drep', 'always_abstain', 'always_no_confidence', 'none']),
    drep_id: z.string().nullable(),
    source: z.enum([
      'blockfrost',
      'local_snapshot',
      'unavailable',
      'not_applicable',
    ]),
  }),
  delegationHistory: z.array(
    z.object({
      drep_id: z.string().optional(),
      drep_name: z.string().optional(),
      is_current: z.boolean(),
      has_script: z.boolean().optional(),
      chain_id: z.string().optional(),
      tx_hash: z.string().optional(),
      timestamp: z.string().optional(),
      delegation_epoch: z.number().optional(),
      event_id: z.string().optional(),
    }),
  ),
  isDelegated: z.boolean(),
});

export async function getPublicVoter(address: string) {
  const voter = await getPublicJson<VoterData>(
    `voters/${encodeURIComponent(address)}`,
    voterResponse,
  );
  return voter?.stake_address === address ? voter : undefined;
}
