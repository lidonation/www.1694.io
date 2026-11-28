import { z } from 'zod';
import { pageNumber, pageSize, routeId } from 'src/common/validation';

/** `:voterIdentity` (stake key, raw address hex or DRep id) / `:stakeKey`. */
export const voterIdentityParam = routeId;

/** Query of GET /voters/:voterIdentity/governance-actions. */
export const voterGovActionsQuerySchema = z.object({
  page: pageNumber(1),
  perPage: pageSize(6),
  drep: z.string().trim().min(1).max(512).optional(),
});
export type VoterGovActionsQuery = z.output<typeof voterGovActionsQuerySchema>;
