import { z } from 'zod';
import type { CycleSummary } from './cycle-summary.contract';
import type { FundingGroup, FundingCycle } from './funding-groups.schema';

export const fundingDirectoryQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  kind: z.enum(['mbo', 'dao', 'group']).optional(),
  role: z.enum(['recipient', 'administrator', 'both']).optional(),
});
export type FundingDirectoryQuery = z.infer<typeof fundingDirectoryQuerySchema>;
/** A cycle as the catalogue read lists it: menu facts plus confirmed dates. */
export type DirectoryCycle = {
  slug: string;
  label: string;
  state: FundingCycle['state'];
  position: number;
  round: NonNullable<FundingCycle['round']>;
  hasRecords: boolean;
  startDate: string;
  endDate: string;
};
export type DirectoryCycleFigures = {
  scope: 'Current' | 'Historical';
  cycle: DirectoryCycle;
  kind: CycleSummary['kind'];
  cards: CycleSummary['cards'];
  bySource: CycleSummary['bySource'];
};
export type DirectoryFundingSummary =
  | {
      state: 'not-applicable';
      model: 'not-applicable';
      label: 'Not applicable';
      reason: string;
    }
  | {
      state: 'available';
      model: FundingGroup['fundingModel'];
      current: DirectoryCycleFigures;
    }
  | {
      state: 'unavailable';
      model: FundingGroup['fundingModel'];
      label: 'Current cycle unavailable';
      reason: string;
      retryable?: true;
      historical: DirectoryCycleFigures | null;
    };
export type FundingDirectoryEntry = FundingGroup & {
  cycles: DirectoryCycle[];
  defaultCycle: string | null;
  fundingRole: { label: string; facts: FundingGroup['fundingRoles'] };
  fundingSummary: DirectoryFundingSummary;
};
export type FundingDirectoryResponse = {
  total: number;
  count: number;
  entries: FundingDirectoryEntry[];
};
