'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { editProposalQuery } from '@/lib/proposalToolbar';

export function useProposalUrl() {
  const params = useSearchParams();
  const router = useRouter();
  const current = params.toString();
  const [navigation, setNavigation] = useState(() => ({
    observed: current,
    pending: [] as string[],
    externalSearch: { query: params.get('search') ?? '' },
  }));
  let { pending, externalSearch } = navigation;
  if (navigation.observed !== current) {
    const acknowledged = pending.indexOf(current);
    const previous = new URLSearchParams(pending.at(-1) ?? navigation.observed);
    const scopeChanged = ['group', 'cycle'].some(
      (key) => params.get(key) !== previous.get(key),
    );
    if (
      acknowledged < 0 &&
      (scopeChanged ||
        (params.get('search') ?? '') !== (previous.get('search') ?? ''))
    )
      externalSearch = { query: params.get('search') ?? '' };
    pending = acknowledged < 0 ? [] : pending.slice(acknowledged + 1);
    setNavigation({ observed: current, pending, externalSearch });
  }
  const effective = pending.at(-1) ?? current;
  const write = (changes: Record<string, string | undefined>) => {
    const next = editProposalQuery(effective, changes).toString();
    if (next === effective) return;
    setNavigation({
      observed: current,
      pending: [...pending, next],
      externalSearch,
    });
    router.replace(`?${next}`, { scroll: false });
  };
  return {
    query: Object.fromEntries(new URLSearchParams(effective)),
    write,
    externalSearch,
  };
}
