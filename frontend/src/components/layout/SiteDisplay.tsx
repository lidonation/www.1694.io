'use client';

import {
  createContext,
  useContext,
  useDeferredValue,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useLocale } from 'next-intl';
import { useServerSetting } from '@/hooks/useSettings';
import { siteDisplaySetting } from '@/lib/settings/definitions';
import { Link } from '@/navigation';
import { emptySiteDisplay, siteDisplaySchema } from '@/lib/siteDisplay';
import { Container } from './Container';
import { headerDestinations } from './header.types';

const DisplayContext = createContext(emptySiteDisplay);
export const useSiteDisplay = () => useContext(DisplayContext);

export function SiteDisplayProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const query = useServerSetting(siteDisplaySetting(locale), {
    queryKey: ['site-display', locale],
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `/api/site-display?locale=${encodeURIComponent(locale)}`,
        {
          cache: 'no-store',
          signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
        },
      );
      if (!response.ok) throw new Error('Site display unavailable');
      return siteDisplaySchema.parse(await response.json());
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: 'always',
    retry: false,
  });
  // Deferred because the answer often lands while the page is still hydrating:
  // an urgent context change makes React hydrate all of it in one blocking task.
  const display = useDeferredValue(
    query.isError ? emptySiteDisplay : (query.data ?? emptySiteDisplay),
  );
  return (
    <DisplayContext.Provider value={display}>
      {children}
    </DisplayContext.Provider>
  );
}

const targets = {
  help: headerDestinations.aboutDreps,
  cip1694: headerDestinations.cip1694,
} as const;

export function SiteNotice() {
  const { notice } = useSiteDisplay();
  const endsAt = notice?.endsAt;
  const [expired, setExpired] = useState<string>();
  useEffect(() => {
    if (!endsAt) return;
    const expiry = Date.parse(endsAt);
    let timer: ReturnType<typeof setTimeout>;
    function checkExpiry() {
      const remaining = expiry - Date.now();
      if (remaining <= 0) setExpired(endsAt);
      else timer = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
    }
    timer = setTimeout(
      checkExpiry,
      Math.min(Math.max(0, expiry - Date.now()), 2_147_483_647),
    );
    return () => clearTimeout(timer);
  }, [endsAt]);

  if (!notice || expired === endsAt) return null;
  return (
    <div
      className="border-border-subtle bg-surface-raised text-text-primary border-b"
      lang={notice.language}
    >
      <Container className="type-body-small py-space-3">
        <p className="[overflow-wrap:anywhere]">
          {notice.message}
          {notice.link && (
            <>
              {' '}
              <Link
                href={targets[notice.link.target]}
                className="underline underline-offset-2"
              >
                {notice.link.label}
              </Link>
            </>
          )}
        </p>
      </Container>
    </div>
  );
}
