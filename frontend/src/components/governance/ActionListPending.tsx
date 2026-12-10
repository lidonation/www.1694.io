'use client';

import { useSearchParams } from 'next/navigation';
import { parseActionListParams } from '@/lib/governanceActionParams';
import { OnChainActionList } from './OnChainActionList';

export function ActionListPending() {
  const params = useSearchParams();
  return (
    <OnChainActionList
      state={parseActionListParams(params).state}
      result={{ kind: 'unavailable' }}
      loading
    />
  );
}
