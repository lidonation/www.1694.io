'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { editProposalQuery } from '@/lib/proposalToolbar';

const SCOPE_KEYS = ['group', 'cycle'] as const;

/** True when the Group or Cycle differs between two addresses. */
function scopeDiffers(a: URLSearchParams, b: URLSearchParams) {
  return SCOPE_KEYS.some((key) => a.get(key) !== b.get(key));
}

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
    if (
      acknowledged < 0 &&
      (scopeDiffers(params, previous) ||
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
    // Scope and page selections are navigations Back should undo; discovery
    // edits refine the same view and replace the entry.
    if (
      scopeDiffers(new URLSearchParams(effective), new URLSearchParams(next)) ||
      changes.page !== undefined
    )
      router.push(`?${next}`, { scroll: false });
    else router.replace(`?${next}`, { scroll: false });
  };
  return {
    query: Object.fromEntries(new URLSearchParams(effective)),
    write,
    externalSearch,
  };
}
