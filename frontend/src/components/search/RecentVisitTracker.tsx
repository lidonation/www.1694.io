'use client';

import { useEffect } from 'react';
import { usePathname } from '@/navigation';
import {
  matchDetailRoute,
  titleFromDocument,
  trackVisit,
} from '@/lib/recentVisits';

/**
 * Remembers each record page a person opens, named by the page's own title,
 * so the global search can offer it again. Pages with no title yet (still
 * loading, or not found) are not remembered.
 */
export function RecentVisitTracker() {
  const pathname = usePathname();
  useEffect(() => {
    const route = matchDetailRoute(pathname);
    if (!route) return;
    let lastTitle: string | null = null;
    const attempt = () => {
      const title = titleFromDocument(document.title);
      if (!title || title === lastTitle) return;
      lastTitle = title;
      // App Router can commit the pathname before streamed metadata. Keep
      // watching so a previous page's title cannot become the saved name.
      trackVisit({ ...route, title });
    };
    const observer = new MutationObserver(attempt);
    observer.observe(document.head, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    const first = setTimeout(attempt, 0);
    return () => {
      observer.disconnect();
      clearTimeout(first);
    };
  }, [pathname]);
  return null;
}
