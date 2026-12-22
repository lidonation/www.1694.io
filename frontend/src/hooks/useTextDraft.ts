'use client';
import { useCallback, useState } from 'react';
import { useAccountDraftKey } from './useAccountDraftKey';

/** Text kept in this tab for one account until it is sent or emptied. */
export function useTextDraft(scope?: string) {
  const draftKey = useAccountDraftKey();
  const key = scope ? draftKey(scope) : null;
  const [text, setText] = useState(() => {
    try {
      return (key && sessionStorage.getItem(key)) || '';
    } catch {
      return '';
    }
  });
  const change = useCallback(
    (value: string) => {
      setText(value);
      if (!key) return;
      try {
        if (value) sessionStorage.setItem(key, value);
        else sessionStorage.removeItem(key);
      } catch {
        /* Keep the live draft when storage is unavailable. */
      }
    },
    [key],
  );
  return [text, change] as const;
}
