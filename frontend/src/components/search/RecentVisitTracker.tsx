'use client';

import { useEffect } from 'react';
import { usePathname } from '@/navigation';
import {
  matchDetailRoute,
  titleFromDocument,
  trackVisit,
} from '@/lib/recentVisits';
import { preferencesRestore } from '@/lib/preferences/store';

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
      const visit = () => trackVisit({ ...route, title });
      // Off may be on its way back from the settings database.
      const restore = preferencesRestore();
      if (restore) void restore.then(visit);
      else visit();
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
