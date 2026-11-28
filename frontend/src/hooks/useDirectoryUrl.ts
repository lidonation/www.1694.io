'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  directoryQuery,
  parseDirectoryState,
  type DirectoryParam,
} from '@/lib/directory';

// `replace`, so Back leaves the directory instead of undoing one filter.
export function useDirectoryUrl() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { replace } = useRouter();
  const current = searchParams.toString();
  const [navigation, setNavigation] = useState({
    observed: current,
    pending: [] as string[],
  });
  let pending = navigation.pending;
  if (navigation.observed !== current) {
    // An intermediate response acknowledges only its own write. A URL not
    // written here is external navigation and supersedes all pending choices.
    const acknowledged = pending.indexOf(current);
    pending = acknowledged < 0 ? [] : pending.slice(acknowledged + 1);
    setNavigation({ observed: current, pending });
  }
  const effective = new URLSearchParams(pending.at(-1) ?? current);
  const state = parseDirectoryState(
    Object.fromEntries(
      [...new Set(effective.keys())].map((key) => [key, effective.getAll(key)]),
    ),
  );
  const write = (
    changes: Partial<Record<DirectoryParam, string | undefined>>,
  ) => {
    const next = directoryQuery(effective.toString(), changes);
    setNavigation({ observed: current, pending: [...pending, next] });
    replace(`${pathname}?${next}`);
  };
  return { state, write };
}
