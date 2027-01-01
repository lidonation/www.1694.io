'use client';

import { useQuery } from '@tanstack/react-query';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { getCatalystTransfers } from '@/services/requests/getCatalystTransfers';

/**
 * The confirmed treasury transfers behind Catalyst funds. Undefined while they load and when the
 * gateway fails: they only add to a page, so it shows nothing in their place.
 */
export function useCatalystTransfers(enabled: boolean) {
  return useQuery({
    queryKey: ['analytics', 'catalyst-transfers', CONFIGURED_NETWORK],
    queryFn: ({ signal }) => getCatalystTransfers(signal),
    enabled,
    retry: false,
    staleTime: 15 * 60_000,
    refetchOnWindowFocus: false,
  }).data;
}
