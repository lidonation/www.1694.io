'use client';

import { useEffect } from 'react';
import { useRouter } from '@/navigation';
import { legacyCipHref } from '@/lib/cip1694/legacyHref';

export function LegacyCipRedirect() {
  const router = useRouter();
  useEffect(() => {
    const redirect = () => {
      const href = legacyCipHref(window.location.hash, window.location.search);
      if (href) router.replace(href);
    };
    redirect();
    window.addEventListener('hashchange', redirect);
    return () => window.removeEventListener('hashchange', redirect);
  }, [router]);
  return null;
}
