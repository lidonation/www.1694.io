import { useSyncExternalStore, type MouseEvent } from 'react';
import {
  directoryListPath,
  directoryReturnHref,
  isPlainClick,
  requestDirectoryReturn,
} from '@/lib/directoryReturn';

const subscribe = () => () => {};

/**
 * Props for a profile's link back to the DRep directory: the list address the
 * person left when they opened this DRep in this tab, or the plain list. The
 * `href` has no locale; following the link restores their place in the list.
 */
export function useDirectoryReturn(drepId: string) {
  const href = useSyncExternalStore(
    subscribe,
    () => directoryReturnHref(drepId),
    () => directoryListPath,
  );
  return {
    href,
    onClick: (event: MouseEvent) => {
      if (isPlainClick(event)) requestDirectoryReturn(drepId);
    },
  };
}
