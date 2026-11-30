'use client';
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { convertDrepPhraseToCIP105 } from '@/lib';
import { getDRepTimelineFigures } from '@/services/requests/getDRepTimelineFigures';

function sourceAdvanced(list: string, figures: string) {
  const parse = (value: string) => /^(?:([a-f0-9]{32}):)?(\d+)$/.exec(value);
  const left = parse(list),
    right = parse(figures);
  if (!left || !right) return false;
  return left[1] !== right[1] || BigInt(left[2]) > BigInt(right[2]);
}

export function useGetDRepTimelineFiguresQuery(
  id: string | string[] | undefined,
  listRevision?: string,
) {
  const canonicalId =
    typeof id === 'string' ? convertDrepPhraseToCIP105(id) : undefined;
  const refreshed = useRef<string | null>(null);
  const query = useQuery({
    queryKey: ['drep-timeline-figures', CONFIGURED_NETWORK, canonicalId],
    queryFn: ({ signal }) => getDRepTimelineFigures(canonicalId!, signal),
    enabled: !!canonicalId,
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const { data, isFetching, refetch } = query;
  useEffect(() => {
    if (!data || isFetching || !listRevision) return;
    const update = `${canonicalId}:${listRevision}`;
    if (
      sourceAdvanced(listRevision, data.sourceRevision) &&
      refreshed.current !== update
    ) {
      refreshed.current = update;
      void refetch();
    }
  }, [canonicalId, data, isFetching, listRevision, refetch]);
  return query;
}
