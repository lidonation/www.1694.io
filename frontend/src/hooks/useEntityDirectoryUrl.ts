'use client';

import { useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  entityDirectoryLocation,
  entityDirectoryNavigation,
  type EntityDirectoryState,
} from '@/lib/entityDirectory';

export function useEntityDirectoryUrl() {
  const current = useSearchParams().toString();
  const pathname = usePathname();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [navigation, setNavigation] = useState({
    observed: current,
    pending: [] as string[],
    dropped: entityDirectoryLocation(current).dropped,
  });
  let pending = navigation.pending;
  if (navigation.observed !== current) {
    const acknowledged = pending.indexOf(current);
    pending = acknowledged < 0 ? [] : pending.slice(acknowledged + 1);
    const keys = entityDirectoryLocation(current).dropped;
    setNavigation({
      observed: current,
      pending,
      dropped: keys.length ? keys : navigation.dropped,
    });
  }
  const effective = pending.at(-1) ?? current;
  const parsed = entityDirectoryLocation(effective);
  useEffect(() => {
    const correction = entityDirectoryLocation(current);
    if (correction.correction)
      router.replace(
        `${pathname}${correction.correction.query ? `?${correction.correction.query}` : ''}`,
        { scroll: false },
      );
  }, [current, pathname, router]);
  const write = (
    changes: Partial<EntityDirectoryState>,
    replace = false,
    dropped = navigation.dropped,
  ) => {
    const next = entityDirectoryNavigation(effective, changes);
    if (next.query === effective) return;
    setNavigation({
      observed: current,
      pending: [...pending, next.query],
      dropped,
    });
    startTransition(() =>
      router[replace ? 'replace' : next.method](
        `${pathname}${next.query ? `?${next.query}` : ''}`,
        { scroll: false },
      ),
    );
  };
  /** Leaves out a setting that only the data shows to be wrong, with the same notice. */
  const drop = (key: keyof EntityDirectoryState) =>
    write({ [key]: undefined }, true, [
      ...new Set([...navigation.dropped, key]),
    ]);
  return { state: parsed.state, write, drop, dropped: navigation.dropped };
}
