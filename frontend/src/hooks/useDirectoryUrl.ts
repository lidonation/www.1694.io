'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  directoryQuery,
  parseDirectoryState,
  type DirectoryParam,
} from '@/lib/directory';

// `replace`, so Back leaves the directory instead of undoing one filter.
export function useDirectoryUrl(matchEligible = false) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { replace } = useRouter();
  const current = searchParams.toString();
  const [isPending, startTransition] = useTransition();
  const [navigation, setNavigation] = useState(() => ({
    observed: current,
    pending: [] as string[],
    externalSearch: { query: searchParams.get('s') ?? '', revision: 0 },
  }));
  let { pending, externalSearch } = navigation;
  if (navigation.observed !== current) {
    // An intermediate response acknowledges only its own write. Only an
    // external change to the search term is allowed to replace the draft:
    // compare with the term last written here, so a link that drops a
    // pending search also brings the draft back to the term it applied.
    const acknowledged = pending.indexOf(current);
    // A transition can temporarily render its previous URL while newer input
    // is pending; do not mistake that rollback for external navigation.
    if (acknowledged < 0 && !isPending) {
      const query = searchParams.get('s') ?? '';
      const written = pending.at(-1) ?? navigation.observed;
      if (query !== (new URLSearchParams(written).get('s') ?? '')) {
        externalSearch = { query, revision: externalSearch.revision + 1 };
      }
    }
    if (acknowledged >= 0 || !isPending) {
      pending = acknowledged < 0 ? [] : pending.slice(acknowledged + 1);
      setNavigation({ observed: current, pending, externalSearch });
    }
  }
  const effective = new URLSearchParams(pending.at(-1) ?? current);
  const state = parseDirectoryState(
    Object.fromEntries(
      [...new Set(effective.keys())].map((key) => [key, effective.getAll(key)]),
    ),
    matchEligible,
  );
  const write = (
    changes: Partial<Record<DirectoryParam, string | undefined>>,
  ) => {
    const next = directoryQuery(effective.toString(), changes);
    if (next === effective.toString()) return;
    setNavigation({
      observed: current,
      pending: [...pending, next],
      externalSearch,
    });
    startTransition(() => replace(`${pathname}?${next}`, { scroll: false }));
  };
  return { state, write, externalSearch, isPending };
}
