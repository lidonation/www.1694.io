'use client';

import { useSearchParams } from 'next/navigation';
import { parseActionListParams } from '@/lib/governanceActionParams';
import { OnChainActionList } from './OnChainActionList';
import type { ActionListProps } from './actionListStates.types';

export function ActionListPending({
  network,
}: Pick<ActionListProps, 'network'>) {
  const params = useSearchParams();
  return (
    <OnChainActionList
      state={parseActionListParams(params).state}
      result={{ kind: 'unavailable' }}
      network={network}
      loading
    />
  );
}
