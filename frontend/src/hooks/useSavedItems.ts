'use client';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  onSavedItemsChange,
  problemOf,
  removeItem,
  savedList,
  type ItemTarget,
  type SavedList,
  type ItemProblem,
} from '@/lib/offline/items';
import type { Progress } from '@/lib/offline/saveItem';
import { onWipe } from '@/lib/offline/wipe';

/**
 * The chosen items and whether each is still on the device (#898). With `id`,
 * only those of one proposal or DRep, so its page does not check all others.
 */
export function useSavedList(id?: string): SavedList | undefined {
  const [list, setList] = useState<SavedList>();
  useEffect(() => {
    let latest = 0;
    const read = async () => {
      const turn = ++latest;
      const next = await savedList(id);
      if (turn === latest) setList(next);
    };
    // The wipe that was announced may still be under way.
    const empty = () => {
      latest++;
      setList({ items: [], blocked: false, cleared: false });
    };
    const visible = () => {
      if (!document.hidden) void read();
    };
    void read();
    const stops = [onSavedItemsChange(read), onWipe(empty)];
    // Another tab, or the browser, may have changed it meanwhile.
    document.addEventListener('visibilitychange', visible);
    return () => {
      latest++;
      document.removeEventListener('visibilitychange', visible);
      stops.forEach((stop) => stop());
    };
  }, [id]);
  return list;
}

export function useItemActions(target: ItemTarget) {
  const client = useQueryClient();
  const [progress, setProgress] = useState<Progress | null>(null);
  const [problem, setProblem] = useState<ItemProblem | null>(null);
  return {
    progress,
    problem,
    async save() {
      setProblem(null);
      setProgress({ done: 0, total: 0 });
      // Asks the browser not to delete this site's data when space runs low.
      void navigator.storage?.persist?.().catch(() => {});
      try {
        const { saveItem } = await import('@/lib/offline/saveItem');
        await saveItem(client, target, setProgress);
      } catch (error) {
        setProblem(problemOf(error));
      }
      setProgress(null);
    },
    async remove(url: string) {
      setProblem(null);
      try {
        await removeItem(url);
        return true;
      } catch {
        setProblem('removeFailed');
        return false;
      }
    },
  };
}
