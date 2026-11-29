'use client';
import { useMemo, useSyncExternalStore } from 'react';

function pictureResource(picture: unknown) {
  let objectUrl: string | null = null;
  const fallback = typeof picture === 'string' ? picture : '';
  return {
    snapshot: () => objectUrl ?? fallback,
    serverSnapshot: () => fallback,
    subscribe: (notify: () => void) => {
      if (!(picture instanceof Blob)) return () => {};
      const url = URL.createObjectURL(picture);
      objectUrl = url;
      notify();
      return () => {
        URL.revokeObjectURL(url);
        objectUrl = null;
      };
    },
  };
}

// A blob URL belongs to the committed subscription, not a speculative render.
export function useProfilePicturePreview(picture: unknown) {
  const resource = useMemo(() => pictureResource(picture), [picture]);
  return useSyncExternalStore(
    resource.subscribe,
    resource.snapshot,
    resource.serverSnapshot,
  );
}
