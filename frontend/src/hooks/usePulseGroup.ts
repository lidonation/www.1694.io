'use client';
import { useEffect, useRef, useState } from 'react';
import type { ActivityItem } from '../../types/activity';
import { getPulseGroup } from '@/services/requests/getPulseGroup';

export function usePulseGroup(
  day: string | undefined,
  drep: string | undefined,
  open: boolean,
) {
  const [state, setState] = useState({
    items: [] as ActivityItem[],
    nextCursor: null as string | null,
    loading: false,
    error: false,
  });
  const load = useRef<() => void>(() => {});
  useEffect(() => {
    if (!day || !open) return;
    let active = true;
    let busy = false;
    let cursor: string | null = null;
    let controller: AbortController | undefined;
    let loaded: ActivityItem[] = [];
    const request = async () => {
      if (!active || busy) return;
      busy = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 10_000);
      setState((s) => ({ ...s, loading: true, error: false }));
      try {
        const page = await getPulseGroup({
          day,
          drep,
          cursor,
          signal: controller.signal,
        });
        if (!active) return;
        if (controller.signal.aborted) throw new Error('Request timed out');
        loaded = [
          ...new Map(
            [...loaded, ...page.items].map((item) => [item.id, item]),
          ).values(),
        ];
        cursor = page.nextCursor;
        setState({
          items: loaded,
          nextCursor: cursor,
          loading: false,
          error: false,
        });
      } catch {
        if (active) setState((s) => ({ ...s, loading: false, error: true }));
      } finally {
        clearTimeout(timeout);
        busy = false;
      }
    };
    load.current = () => {
      void request();
    };
    queueMicrotask(() => {
      if (!active) return;
      setState({ items: [], nextCursor: null, loading: true, error: false });
      void request();
    });
    return () => {
      active = false;
      controller?.abort();
      load.current = () => {};
    };
  }, [day, drep, open]);
  return { ...state, load: () => load.current() };
}
