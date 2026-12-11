import { cache } from 'react';
import { getPublicJson } from './getPublicJson';
import { mboGroupsSchema, type MboGroup } from '@/lib/mboGroups';

// Unlike proposalFundingGroupsSchema this retains identities without a process
// (including PRAGMA); routes and sitemap must use the same public inventory.
export const getMboGroups = cache(() =>
  getPublicJson<MboGroup[]>('funding-groups', mboGroupsSchema),
);
