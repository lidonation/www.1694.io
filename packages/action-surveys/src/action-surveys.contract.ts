import { z } from 'zod';

export const txHash = z.string().regex(/^[0-9a-f]{64}$/);
export const surveyIndex = z.number().int().min(0).max(65535);
export const actionRef = z
  .string()
  .regex(/^[0-9a-f]{64}#(0|[1-9][0-9]{0,4})$/)
  .refine((value) => Number(value.split('#')[1]) <= 65535);
export const CHOICES = ['Yes', 'No', 'Abstain'] as const;
export const DREP = 0;
export const STAKE_POOL = 1;
export const COMMITTEE_MEMBER = 2;
export const STAKEHOLDER = 3;
export const OFFLINE_SURVEY_ROLES = [STAKE_POOL, COMMITTEE_MEMBER] as const;
export const PLATFORM_SURVEY_ROLES = [
  DREP,
  ...OFFLINE_SURVEY_ROLES,
  STAKEHOLDER,
] as const;
export type SurveyVoterRole = (typeof PLATFORM_SURVEY_ROLES)[number];
export const surveyReference = z.strictObject({
  txHash,
  index: surveyIndex,
  source: z.enum(['linked', 'pinned', 'platform']),
});
export type SurveyReference = z.infer<typeof surveyReference>;
export interface SurveyAssignment {
  txHash: string;
  index: number;
  source: 'linked' | 'pinned' | 'platform';
  question: number;
  options: { yes: number; no: number; abstain: number };
}
