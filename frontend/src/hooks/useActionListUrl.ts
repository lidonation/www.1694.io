'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  parseActionListParams,
  writeActionListParams,
  type ActionListState,
} from '@/lib/governanceActionParams';

export function useActionListUrl(observedState: ActionListState) {
  const pathname = usePathname();
  const { push } = useRouter();
  const current = writeActionListParams(observedState).toString();
  const [isPending, startTransition] = useTransition();
  const [navigation, setNavigation] = useState({
    observed: current,
    pending: [] as string[],
    externalSearch: { query: observedState.q },
  });
  let { pending, externalSearch } = navigation;
  if (navigation.observed !== current) {
    const acknowledged = pending.indexOf(current);
    if (acknowledged < 0) externalSearch = { query: observedState.q };
    pending = acknowledged < 0 ? [] : pending.slice(acknowledged + 1);
    setNavigation({ observed: current, pending, externalSearch });
  }
  const state = parseActionListParams(
    new URLSearchParams(pending.at(-1) ?? current),
  ).state;
  const write = (changes: Partial<ActionListState>) => {
    const next = writeActionListParams(state, changes).toString();
    if (next === (pending.at(-1) ?? current)) return;
    setNavigation({
      observed: current,
      pending: [...pending, next],
      externalSearch,
    });
    startTransition(() =>
      push(`${pathname}${next ? `?${next}` : ''}`, { scroll: false }),
    );
  };
  return { state, write, isPending, externalSearch };
}
