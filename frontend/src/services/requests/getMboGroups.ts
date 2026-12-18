import { cache } from 'react';
import { getPublicJson } from './getPublicJson';
import { mboGroupsSchema, type MboGroup } from '@/lib/mboGroups';

// Unlike proposalFundingGroupsSchema this retains identities without a process
// (including PRAGMA); routes and sitemap must use the same public inventory.
// Ten seconds: this read gates MBO group pages, so a loaded backend should
// still answer before the page falls back to its failed state.
export const getMboGroups = cache(() =>
  getPublicJson<MboGroup[]>('funding-groups', mboGroupsSchema, {}, 10_000),
);
