import { urls } from '@/constants/urls';
import { profileLookupId } from '@/lib/profileRoute';
import { rationaleKey, votesRequest } from '@/lib/drepVotes';
import {
  DREP_VOTES_PAGE_SIZE,
  type DRepGovActionsVotes,
  type DRepVoteLocation,
} from '../../../types/drep-votes';
import type { VotesOpening, VotesState } from '../../../types/votes-tab';

export async function getPublicVotes(
  drepId: string,
  state: VotesState,
): Promise<VotesOpening> {
  const opening: VotesOpening = {
    request: votesRequest(state),
    rationales: {},
  };
  const id = profileLookupId(drepId);
  if (!id) return opening;
  const signal = AbortSignal.timeout(5000);
  const read = async (
    path: string,
    params: URLSearchParams,
  ): Promise<unknown> => {
    const response = await fetch(
      `${urls.baseServerUrl.replace(/\/$/, '')}${path}?${params}`,
      {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        headers: { Accept: 'application/json' },
        signal,
      },
    );
    if (!response.ok) throw new Error('Votes unavailable');
    return response.json();
  };
  try {
    const path = `/dreps/${encodeURIComponent(id)}/gov-actions-votes`;
    if (state.action) {
      const location = (await read(
        `${path}/locate`,
        new URLSearchParams({ actionId: state.action }),
      )) as DRepVoteLocation;
      if (
        location.actionId !== state.action ||
        typeof location.found !== 'boolean' ||
        (location.found && !Array.isArray(location.page?.data))
      )
        throw new Error('Invalid location');
      opening.location = location;
    } else {
      const page = (await read(
        path,
        new URLSearchParams({
          page: String(state.page),
          perPage: String(DREP_VOTES_PAGE_SIZE),
          ...state.filters,
        }),
      )) as DRepGovActionsVotes;
      if (!Array.isArray(page?.data)) throw new Error('Invalid votes');
      opening.page = page;
    }
    const page = opening.page ?? opening.location?.page;
    const anchors = new Map(
      (page?.data ?? [])
        .slice(0, DREP_VOTES_PAGE_SIZE)
        .filter(
          (row) =>
            row.vote !== 'Did not vote' &&
            row.rationale?.url &&
            row.rationale.hash,
        )
        .map((row) => [
          rationaleKey(row.rationale!.url, row.rationale!.hash),
          row.rationale!,
        ]),
    );
    await Promise.all(
      Array.from(anchors.values()).map(async (anchor) => {
        try {
          const metadata = await read(
            '/dreps/vote-rationale',
            new URLSearchParams({ url: anchor.url, hash: anchor.hash }),
          );
          opening.rationales[rationaleKey(anchor.url, anchor.hash)] = metadata;
        } catch {
          opening.incomplete = true;
          /* A missing excerpt does not erase the chain record. */
        }
      }),
    );
    return opening;
  } catch {
    return { request: opening.request, rationales: {}, failed: true };
  }
}
