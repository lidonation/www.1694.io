'use client';
import { useCallback, useContext, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { UnsavedChangesContext } from '@/components/providers/UnsavedChangesProvider';

const TIMEOUT_MS = 30_000;

/** Why a page did or did not open. `unsaved`: the person is being asked. */
export type ShowPageOutcome = 'opened' | 'unsaved' | 'elsewhere' | 'timeout';
export type ShowPage = (
  url: string,
  signal?: AbortSignal,
) => Promise<ShowPageOutcome>;

/**
 * Opens a page of this site for an agent, and answers once the person sees it.
 * The unsaved changes warning comes first, as for any link.
 */
export function useShowPage(): ShowPage {
  const registry = useContext(UnsavedChangesContext);
  const pathname = usePathname();
  const pathChanges = useRef(new EventTarget());

  useEffect(() => {
    pathChanges.current.dispatchEvent(new Event('change'));
  }, [pathname]);

  return useCallback(
    async (url, signal) => {
      if (!registry) throw new Error('UnsavedChangesProvider is required');
      signal?.throwIfAborted();
      const target = new URL(url).pathname;
      const isShown = () => location.pathname === target;
      if (isShown()) return 'opened';
      if (!registry.open(target)) return 'unsaved';

      const waiting = new AbortController();
      const outcome = await new Promise<ShowPageOutcome>((resolve, reject) => {
        const until = { signal: waiting.signal };
        pathChanges.current.addEventListener(
          'change',
          () => resolve(isShown() ? 'opened' : 'elsewhere'),
          until,
        );
        // Some pages load as a new document, which ends the call. An agent
        // that can still hear an answer would otherwise get an AbortError.
        window.addEventListener('pagehide', () => resolve('opened'), until);
        AbortSignal.timeout(TIMEOUT_MS).addEventListener(
          'abort',
          () => resolve('timeout'),
          until,
        );
        signal?.addEventListener('abort', () => reject(signal.reason), until);
      }).finally(() => waiting.abort());
      return outcome;
    },
    [registry],
  );
}
