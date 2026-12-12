import { z } from 'zod';

/**
 * Body of POST /dreps/new and POST /dreps/:id/update. Unknown keys are
 * stripped (the Drep table has no editable columns of its own).
 */
export const createDrepSchema = z.object({
  stake_addr: z.string().min(1).optional(),
  voter_id: z.string().min(1).optional(),
  drep_bech32: z.string().min(1).optional(),
  signatures: z
    .array(
      z.object({
        signature: z.string().min(1),
        key: z.string().min(1),
        type: z.enum(['drep', 'signer']),
      }),
    )
    .min(1),
});

export type createDrepDto = z.infer<typeof createDrepSchema>;
