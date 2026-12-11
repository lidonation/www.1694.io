'use client';

import { useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { mboLocation, mboNavigation, type MboUrlState } from '@/lib/mboRoutes';

// Like useEntityDirectoryUrl, queued writes compose while Next acknowledges
// intermediate navigations. A history navigation discards the optimistic queue.
export function useMboUrl(detail = false, correct = true) {
  const current = useSearchParams().toString();
  const pathname = usePathname();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [navigation, setNavigation] = useState({
    observed: current,
    pending: [] as string[],
    dropped: mboLocation(current, detail).dropped,
  });
  let pending = navigation.pending;
  if (navigation.observed !== current) {
    const acknowledged = pending.indexOf(current);
    pending = acknowledged < 0 ? [] : pending.slice(acknowledged + 1);
    const keys = mboLocation(current, detail).dropped;
    setNavigation({
      observed: current,
      pending,
      dropped: keys.length ? keys : navigation.dropped,
    });
  }
  const effective = pending.at(-1) ?? current;
  useEffect(() => {
    if (!correct) return;
    const correction = mboLocation(current, detail).correction;
    if (correction)
      router.replace(
        `${pathname}${correction.query ? `?${correction.query}` : ''}`,
        { scroll: false },
      );
  }, [correct, current, detail, pathname, router]);
  const write = (
    changes: Partial<MboUrlState>,
    method?: 'push' | 'replace',
  ) => {
    const next = mboNavigation(effective, changes, detail, method);
    if (next.query === effective) {
      if (navigation.dropped.some((key) => key in changes))
        setNavigation({
          ...navigation,
          dropped: navigation.dropped.filter((key) => !(key in changes)),
        });
      return;
    }
    setNavigation({
      observed: current,
      pending: [...pending, next.query],
      dropped: navigation.dropped.filter((key) => !(key in changes)),
    });
    startTransition(() =>
      router[next.method](`${pathname}${next.query ? `?${next.query}` : ''}`, {
        scroll: false,
      }),
    );
  };
  return {
    state: mboLocation(effective, detail).state,
    write,
    dropped: navigation.dropped,
  };
}
