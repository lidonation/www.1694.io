import { z } from 'zod';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const index = z.number().int().min(0).max(65535);
export const actionRef = z
  .string()
  .regex(/^[0-9a-f]{64}#(0|[1-9][0-9]{0,4})$/)
  .refine((value) => Number(value.split('#')[1]) <= 65535);
export const pinSchema = z
  .object({
    action: actionRef,
    survey: z.object({ txHash: hash, index }).strict(),
  })
  .strict();
export type Pin = z.infer<typeof pinSchema>;
export const CHOICES = ['Yes', 'No', 'Abstain'] as const;
export const DREP = 0;
export const STAKEHOLDER = 3;
export interface SurveyAssignment {
  txHash: string;
  index: number;
  source: 'linked' | 'pinned' | 'platform';
  question: number;
  options: { yes: number; no: number; abstain: number };
}
export const LOCK_ACTION_SURVEYS = 'SELECT pg_advisory_xact_lock(1694, 576)';
