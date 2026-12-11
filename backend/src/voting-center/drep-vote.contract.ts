import { z } from 'zod';
import { feeChoiceSchema } from '../voting-center-fees/fees.contract';
import { IPFS_ANCHOR_URI } from './delegator-signal-metadata';
import { CHOICES } from './drep-queue.contract';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
export const voteSurvey = z.strictObject({
  txHash: hash,
  index: z.number().int().min(0).max(65535),
  source: z.enum(['linked', 'pinned', 'platform']),
});
export const voteDraftRequest = z.strictObject({
  credential: z.string().min(1).max(128),
  choice: z.enum(CHOICES),
  survey: voteSurvey.nullable(),
  rationale: z
    .strictObject({
      url: z.string().regex(IPFS_ANCHOR_URI),
      hash,
    })
    .nullable(),
  fee: feeChoiceSchema,
});
export type VoteDraftRequest = z.infer<typeof voteDraftRequest>;
