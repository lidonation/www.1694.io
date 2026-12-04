'use client';
import { useEffect, useRef, useState } from 'react';
import {
  getPulseGroup,
  type PulseGroupMember,
} from '@/services/requests/getPulseGroup';

interface PulseGroupState {
  items: PulseGroupMember[];
  nextCursor: string | null;
  loading: boolean;
  error: boolean;
}
const IDLE: PulseGroupState = {
  items: [],
  nextCursor: null,
  loading: false,
  error: false,
};

/**
 * Members of one small-delegation day, read on demand while `open`. Each open
 * session pages from the newest member with one request in flight; closing,
 * unmounting or a scope change cancels it and clears the session.
 */
export function usePulseGroup(
  day: string | undefined,
  drep: string | undefined,
  open: boolean,
) {
  const [state, setState] = useState(IDLE);
  const load = useRef<() => void>(() => {});
  useEffect(() => {
    if (!day || !open) return;
    let active = true;
    let busy = false;
    let cursor: string | null = null;
    let controller: AbortController | undefined;
    let loaded: PulseGroupMember[] = [];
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
    // Deferred so the effect body itself never sets state.
    queueMicrotask(() => void request());
    return () => {
      active = false;
      controller?.abort();
      load.current = () => {};
      // A reopened list must never show the previous session's members.
      setState(IDLE);
    };
  }, [day, drep, open]);
  return { ...state, load: () => load.current() };
}
