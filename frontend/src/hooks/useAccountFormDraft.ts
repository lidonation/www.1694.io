'use client';
import { useEffect } from 'react';
import type { FieldValues, UseFormReset, UseFormWatch } from 'react-hook-form';
import { useAccountDraftKey } from '@/hooks/useAccountDraftKey';

export function useAccountFormDraft<T extends FieldValues>(
  id: string,
  watch: UseFormWatch<T>,
  reset: UseFormReset<T>,
  seed?: unknown,
) {
  // Captured at mount: a render after an owner change must not write into the new account.
  const key = useAccountDraftKey()(`form:${id}`);
  useEffect(() => {
    if (!key) return;
    try {
      const saved = sessionStorage.getItem(key) ?? localStorage.getItem(key);
      if (saved) {
        // Typed work goes over what the form already holds: a picture kept
        // as a file is not in the typed copy and must not be cleared by it.
        const typed = JSON.parse(saved);
        reset((current) => ({ ...current, ...typed }));
        sessionStorage.setItem(key, saved);
        localStorage.removeItem(key);
      }
    } catch {
      /* Storage can be disabled, full, or contain an obsolete draft. */
    }
    const subscription = watch((values, { type }) => {
      if (type !== 'change') return;
      try {
        sessionStorage.setItem(
          key,
          JSON.stringify(values, (_key, value) =>
            value instanceof File || value instanceof FileList
              ? undefined
              : value,
          ),
        );
      } catch {
        /* An unavailable device store must not prevent editing. */
      }
    });
    return () => subscription.unsubscribe();
  }, [key, watch, reset, seed]);
  return () => {
    if (!key) return;
    try {
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
    } catch {
      /* A completed action must not fail because storage is unavailable. */
    }
  };
}
