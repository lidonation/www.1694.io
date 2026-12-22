'use client';

import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef } from 'react';
import { headerDestinations } from './header.types';
import './route-cloud.css';

// Only public landing pages, never a signing, payment or editing workflow.
const destinations = new Set<string>([
  ...Object.values(headerDestinations),
  '/cardano-mbos-groups',
  '/cardano-treasury-funded-entities',
]);

export function RouteCloud() {
  const pathname = usePathname();
  const layer = useRef<HTMLDivElement>(null);
  const previous = useRef<string | undefined>(undefined);
  const restored = useRef<string | null>(null);

  useLayoutEffect(() => {
    const remember = () => {
      restored.current = window.location.pathname;
    };
    window.addEventListener('popstate', remember, true);
    return () => window.removeEventListener('popstate', remember, true);
  }, []);

  useLayoutEffect(() => {
    const node = layer.current;
    if (!node?.animate || !pathname || !window.matchMedia) return;
    const path = pathname.replace(/^\/[^/]+/, '').replace(/\/$/, '') || '/';
    const section = path.split('/')[1];
    const first = previous.current === undefined;
    const same = previous.current === section;
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    let animation: Animation | undefined;
    const stop = () => animation?.cancel();
    // Defer until the committed tree is available. Strict Mode's throwaway
    // mount and superseded routes must not consume the first arrival.
    const frame = requestAnimationFrame(() => {
      const back = restored.current === pathname;
      restored.current = null;
      previous.current = section;
      if (
        same ||
        back ||
        !motion.matches ||
        document.documentElement.dataset.motion === 'reduce' ||
        !destinations.has(path) ||
        document.querySelector('main [data-system-page]') ||
        (first &&
          (
            performance.getEntriesByType('navigation')[0] as
              PerformanceNavigationTiming | undefined
          )?.type === 'back_forward')
      )
        return;
      animation = node.animate(
        [
          {
            opacity: first ? 0.45 : 0.34,
            transform: `translateY(${first ? -36 : -20}px)`,
          },
          {
            offset: 0.32,
            opacity: first ? 0.42 : 0.3,
            transform: `translateY(${first ? -16 : -9}px)`,
          },
          { opacity: 0, transform: 'none' },
        ],
        { duration: first ? 1200 : 650, easing: 'ease-in-out' },
      );
    });
    // A cached page can resume a queued frame on Back or Forward.
    const hide = () => {
      cancelAnimationFrame(frame);
      previous.current = section;
      restored.current = null;
      stop();
    };
    motion.addEventListener('change', stop);
    window.addEventListener('pagehide', hide);
    return () => {
      cancelAnimationFrame(frame);
      stop();
      motion.removeEventListener('change', stop);
      window.removeEventListener('pagehide', hide);
    };
  }, [pathname]);

  return <div ref={layer} aria-hidden="true" className="route-cloud" />;
}
