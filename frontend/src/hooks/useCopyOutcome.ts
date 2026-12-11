'use client';

import { useEffect, useRef, useState } from 'react';
import { handleCopyText } from '@/lib/utils';

export type CopyOutcome = 'copied' | 'copyFailed';

/** Copies text and reports the outcome for four seconds; a result that lands after unmount is ignored. */
export function useCopyOutcome() {
  const [outcome, setOutcome] = useState<CopyOutcome | null>(null);
  const scope = useRef({
    mounted: true,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  });
  useEffect(() => {
    const current = scope.current;
    current.mounted = true;
    return () => {
      current.mounted = false;
      clearTimeout(current.timer);
    };
  }, []);
  const report = (next: CopyOutcome) => {
    const current = scope.current;
    if (!current.mounted) return;
    setOutcome(next);
    clearTimeout(current.timer);
    current.timer = setTimeout(() => setOutcome(null), 4000);
  };
  const copy = (text: string) =>
    handleCopyText(
      text,
      () => report('copied'),
      () => report('copyFailed'),
    );
  return { outcome, copy };
}
