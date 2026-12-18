import axiosInstance from '../axiosInstance';

export type HandleResolutionKind = 'handle' | 'nft_subhandle' | 'drep';

export type HandleResolution = {
  handle: string;
  kind: HandleResolutionKind;
  holder: string;
  holderType: 'wallet' | 'enterprise' | 'script';
  drepId?: string;
  checkedAt: string;
};

/** Explicit handle lookup for search and /voters/$handle. The caller shows
 * nothing until this settles; slow and failed answers have their own states.
 * Throws the axios error so the card can tell a miss (404) from an outage. */
export async function getHandleResolution(
  name: string,
  signal?: AbortSignal,
): Promise<HandleResolution> {
  const response = await axiosInstance.get<HandleResolution>(
    `/handles/resolve/${encodeURIComponent(name)}`,
    { signal },
  );
  return response.data;
}
