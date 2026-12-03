'use client';

import { useSearchParams } from 'next/navigation';
import { parseActionListParams } from '@/lib/governanceActionParams';
import { OnChainActionList } from './OnChainActionList';

export function ActionListPending({
  network,
}: {
  network: 'mainnet' | 'preview';
}) {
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
