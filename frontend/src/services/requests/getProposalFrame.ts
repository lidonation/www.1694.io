import { cache } from 'react';
import { cycleSlugs } from '@/lib/proposalScope';
import { z } from 'zod';
import { getPublicJson } from './getPublicJson';
import {
  type FundingGroup,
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
      getPublicJson<FundingGroup[]>(
        'funding-groups',
        proposalFundingGroupsSchema,
      ),
      getPublicJson<CycleProposalList>(
        'actions-proposals',
        cycleProposalListSchema,
        params,
      ),
    ]);
    // The browser reads the details of several cycles itself.
    const detail =
      result?.cycle && cycleSlugs(result.cycle).length === 1
        ? await getPublicJson<z.infer<typeof fundingCycleSchema>>(
            `funding-groups/${encodeURIComponent(result.group)}/cycles/${encodeURIComponent(result.cycle)}`,
            fundingCycleSchema,
          )
        : undefined;
    return { query, groups, result, detail };
  },
);
