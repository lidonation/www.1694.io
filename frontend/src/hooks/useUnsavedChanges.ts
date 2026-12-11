'use client';
import { useContext, useLayoutEffect, useRef } from 'react';
import { UnsavedChangesContext } from '@/components/providers/UnsavedChangesProvider';
import type { UnsavedChangesOptions } from '@/lib/unsavedChanges.types';

export function useUnsavedChanges(options: UnsavedChangesOptions) {
  const registry = useContext(UnsavedChangesContext);
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const markSaved = () => {
    latest.current = { ...latest.current, dirty: false };
  };
  useLayoutEffect(() => {
    if (!registry) throw new Error('UnsavedChangesProvider is required');
    return registry.register({
      blocks: (destination) =>
        latest.current.dirty &&
        !(destination && latest.current.allowNavigation?.(destination)),
      work: () => latest.current.work ?? 'note',
      noteDraft: () => latest.current.noteDraft?.(),
      markSaved: () => {
        latest.current = { ...latest.current, dirty: false };
      },
    });
  }, [registry]);
  return { markSaved };
}

export function useMarkWorkSaved() {
  return useContext(UnsavedChangesContext)?.markSaved;
}
