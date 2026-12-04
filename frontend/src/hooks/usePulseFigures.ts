'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ActivityFigures } from '../../types/activity';
import type { PulseFiguresState } from '@/components/pulse/types';
import { getPulseFigures } from '@/services/requests/getPulseFigures';

export function usePulseFigures(paused: boolean) {
  const [state, setState] = useState<PulseFiguresState>({ error: false });
  const pausedRef = useRef(paused);
  useLayoutEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  const revision = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const receive = useCallback((figures: ActivityFigures) => {
    revision.current++;
    if (!pausedRef.current)
      setState({ figures, error: false, updatedAt: Date.now() });
  }, []);
  const refresh = useCallback(async () => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    const version = ++revision.current;
    const timeout = window.setTimeout(() => request.abort(), 10_000);
    try {
      const figures = await getPulseFigures(request.signal);
      if (
        !request.signal.aborted &&
        version === revision.current &&
        !pausedRef.current
      )
        setState({ figures, error: false, updatedAt: Date.now() });
    } catch {
      if (
        controller.current === request &&
        version === revision.current &&
        !pausedRef.current
      )
        setState((s) => ({ ...s, error: true }));
    } finally {
      clearTimeout(timeout);
    }
  }, []);
  const cancel = useCallback(() => {
    revision.current++;
    controller.current?.abort();
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void refresh();
    });
    return () => {
      cancelAnimationFrame(frame);
      cancel();
    };
  }, [refresh, cancel]);
  return { ...state, receive, refresh };
}
