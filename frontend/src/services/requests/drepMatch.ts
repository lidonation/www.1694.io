import { z } from 'zod';
import { getGovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';

const panelLimit = 5;
// A DRep is ranked only after sharing this many closed actions with the viewer.
const minimumShared = 5;
// Over-fetch so rows below the minimum cannot leave the panel short of five.
const requestLimit = 20;
const count = z.number().int().nonnegative();
const matchResponse = z.object({
  data: z.array(
    z.object({
      view: z.string().min(1),
      given_name: z.string().nullish(),
      match: z
        .object({
          matchedActions: count,
          sharedActions: count,
          percentage: z.number().int().min(0).max(100).nullable(),
        })
        .nullish(),
    }),
  ),
});

export function readMatchRows(input: unknown) {
  return matchResponse
    .parse(input)
    .data.flatMap(({ match, ...row }) =>
      match &&
      match.percentage !== null &&
      match.sharedActions >= minimumShared &&
      match.matchedActions <= match.sharedActions
        ? [{ ...row, match: { ...match, percentage: match.percentage } }]
        : [],
    )
    .slice(0, panelLimit);
}

export async function getDrepMatches(
  credential: string,
  signal?: AbortSignal,
  search?: string,
) {
  const { data } = await axiosInstance.get('/dreps', {
    params: {
      sort: 'match',
      order: 'desc',
      perPage: requestLimit,
      s: search,
      includeRetired: search ? 'true' : undefined,
    },
    signal,
  });
  const session = await getGovernanceSession();
  signal?.throwIfAborted();
  if (session?.role !== 'delegator' || session.credential !== credential)
    throw new Error('Governance session changed');
  return readMatchRows(data);
}

export type MatchScore = ReturnType<typeof readMatchRows>[number]['match'];
