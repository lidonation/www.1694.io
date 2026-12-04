import { cache } from 'react';
import { z } from 'zod';
import { getPublicJson } from './getPublicJson';
import {
  fundingGroupSchema,
  proposalFundingGroupsSchema,
  fundingCycleSchema,
  type ProposalFrameSeed,
} from '@/lib/fundingGroups';
import {
  cycleProposalListSchema,
  type CycleProposalList,
} from '@/lib/cycleProposalList';
export const getProposalFrame = cache(
  async (query: string): Promise<ProposalFrameSeed> => {
    const params = Object.fromEntries(new URLSearchParams(query));
    const [groups, result] = await Promise.all([
      getPublicJson<z.infer<typeof fundingGroupSchema>[]>(
        'funding-groups',
        proposalFundingGroupsSchema,
      ),
      getPublicJson<CycleProposalList>(
        'actions-proposals',
        cycleProposalListSchema,
        params,
      ),
    ]);
    const detail = result?.cycle
      ? await getPublicJson<z.infer<typeof fundingCycleSchema>>(
          `funding-groups/${encodeURIComponent(result.group)}/cycles/${encodeURIComponent(result.cycle)}`,
          fundingCycleSchema,
        )
      : undefined;
    return { query, groups, result, detail };
  },
);
