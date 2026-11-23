'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useQuery } from 'react-query';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { convertDrepPhraseToCIP105 } from '@/lib';
import { useNoteReaderKey } from './useNoteReaderKey';
import { useWallet } from '@/context/globalContext';

export const useGetDRepTimelineQuery = (
  idOrVoterId: string | string[] | undefined,
  filterValues?: string[] | undefined,
  minItems: number = 10,
) => {
  const [epochs, setEpochs] = useState<any[]>([]);
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const {
    wallet: { stakeKey, stakeKeyBech32 },
  } = useWallet();
  const { addWarningAlert } = useGlobalNotifications();

  const readerKey = useNoteReaderKey();
  const scope = JSON.stringify([
    readerKey,
    filterValues,
    stakeKey,
    stakeKeyBech32,
    idOrVoterId,
  ]);
  const [queryScope, setQueryScope] = useState(scope);
  const currentScopeRef = useRef(scope);
  const scopeChanged = queryScope !== scope;
  useLayoutEffect(() => {
    currentScopeRef.current = scope;
  }, [scope]);

  const [loadDirection, setLoadDirection] = useState<'older' | 'newer'>(
    'older',
  );
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [hasNextPage, setHasNextPage] = useState(true);
  const [hasPrevPage, setHasPrevPage] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [prevCursor, setPrevCursor] = useState<string | null>(null);

  useEffect(() => {
    if (queryScope !== scope) {
      setQueryScope(scope);
      setEpochs([]);
      setIsInitialLoad(true);
      setCursor(undefined);
      setLoadDirection('older');
      setHasNextPage(true);
      setHasPrevPage(false);
      setNextCursor(null);
      setPrevCursor(null);
    }
  }, [scope, queryScope]);

  const { isLoading } = useQuery({
    queryKey: [
      QUERY_KEYS.getDRepTimelineKey,
      readerKey,
      idOrVoterId,
      cursor,
      filterValues,
      stakeKey,
      stakeKeyBech32,
      minItems,
      loadDirection,
    ],
    queryFn: async () => {
      const cip105Id = convertDrepPhraseToCIP105(idOrVoterId as string);
      const data = await getDRepTimeline(
        cip105Id,
        stakeKey,
        stakeKeyBech32,
        undefined, // endTime
        undefined, // startTime
        cursor,
        filterValues,
        minItems,
        loadDirection,
      );
      return { data, scope };
    },
    enabled:
      typeof window !== 'undefined' &&
      !!idOrVoterId &&
      filterValues !== null &&
      !scopeChanged,
    refetchOnWindowFocus: false,
    keepPreviousData: false,
    cacheTime: 0,
    onSuccess: ({ data: newData, scope: responseScope }) => {
      if (responseScope !== currentScopeRef.current) return;
      const incomingEpochs = newData?.epochs || [];

      if (incomingEpochs.length === 0 && isInitialLoad) {
        addWarningAlert('No activity found for this DRep.');
        setIsInitialLoad(false);
        setHasNextPage(false);
        setHasPrevPage(false);
        return;
      }

      setNextCursor(newData.nextCursor);
      setPrevCursor(newData.prevCursor);
      setHasNextPage(!!newData.nextCursor);
      setHasPrevPage(!!newData.prevCursor);

      setEpochs((prevEpochs) => {
        if (prevEpochs.length < 1) {
          setIsInitialLoad(false);
          return incomingEpochs;
        }

        // Merge epochs logically
        const combined =
          loadDirection === 'newer'
            ? [...incomingEpochs, ...prevEpochs]
            : [...prevEpochs, ...incomingEpochs];

        // Deduplicate epochs by epochNo
        const seenEpochs = new Set();
        return combined
          .reduce((acc, epoch) => {
            if (!seenEpochs.has(epoch.epochNo)) {
              seenEpochs.add(epoch.epochNo);
              acc.push(epoch);
            } else {
              // Merge items into existing epoch if it's already there
              const existingEpoch = acc.find(
                (e) => e.epochNo === epoch.epochNo,
              );
              if (existingEpoch) {
                const allItems =
                  loadDirection === 'newer'
                    ? [...epoch.items, ...existingEpoch.items]
                    : [...existingEpoch.items, ...epoch.items];

                // Deduplicate items by ID
                const seenItems = new Set();
                existingEpoch.items = allItems.filter((item) => {
                  if (seenItems.has(item.id)) return false;
                  seenItems.add(item.id);
                  return true;
                });
              }
            }
            return acc;
          }, [] as any[])
          .sort((a, b) => b.epochNo - a.epochNo);
      });
      setIsInitialLoad(false);
    },
  });

  return {
    DRepActivity: scopeChanged ? [] : epochs, // Map epochs to activity for existing components to start with
    epochs: scopeChanged ? [] : epochs,
    isDRepActivityLoading: isLoading,
    isInitialLoad: scopeChanged || isInitialLoad,
    hasNextPage: scopeChanged || hasNextPage,
    hasPrevPage: !scopeChanged && hasPrevPage,
    nextCursor: scopeChanged ? null : nextCursor,
    prevCursor: scopeChanged ? null : prevCursor,
    setCursor,
    setLoadDirection,
    loadDirection,
  };
};
