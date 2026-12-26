import { z } from 'zod';
import { pageNumber, pageSize } from '../common/validation/primitives';

export const governanceActionTypes = {
  'treasury-withdrawal': 'treasury_withdrawals',
  'parameter-change': 'parameter_change',
  'hard-fork': 'hard_fork_initiation',
  'committee-update': 'new_committee',
  'new-constitution': 'new_constitution',
  'no-confidence': 'no_confidence',
  info: 'info_action',
} as const;
type PublicGovernanceActionType = keyof typeof governanceActionTypes;
/** Derived from the stored-type map so a new public slug cannot drift from its SQL mapping. */
export const governanceActionTypeSchema = z.enum(
  Object.keys(governanceActionTypes) as [
    PublicGovernanceActionType,
    ...PublicGovernanceActionType[],
  ],
);
/**
 * `pending`: voting has closed but the chain has not recorded the outcome yet.
 * An action can still be ratified at the boundary after its last voting epoch.
 */
export const governanceActionStatusSchema = z.enum([
  'voting',
  'pending',
  'ratified',
  'enacted',
  'expired',
  'dropped',
]);
export const governanceActionsQuerySchema = z
  .object({
    q: z.string().max(512).default(''),
    type: governanceActionTypeSchema.optional(),
    status: governanceActionStatusSchema.optional(),
    sort: z
      .enum(['newest', 'oldest', 'ending', 'withdrawal'])
      .default('newest'),
    page: pageNumber(1),
    pageSize: pageSize(10),
  })
  .refine((value) => Number.isSafeInteger((value.page - 1) * value.pageSize), {
    path: ['page'],
    message: 'Page offset is too large',
  });
export type GovernanceActionsQuery = z.infer<
  typeof governanceActionsQuerySchema
>;
export type GovernanceActionType = z.infer<typeof governanceActionTypeSchema>;
export type GovernanceActionStatus = z.infer<
  typeof governanceActionStatusSchema
>;

/** The ledger's action type name to the public slug. */
export const publicActionType = new Map(
  Object.entries(governanceActionTypes).map(([slug, stored]) => [
    stored as string,
    slug as GovernanceActionType,
  ]),
);
