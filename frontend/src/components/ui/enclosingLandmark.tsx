'use client';

import { createContext, useContext } from 'react';

/**
 * The accessible name of the landmark a table sits in, such as an analytics
 * chart section named after its chart. A table scroller whose caption repeats
 * that name would be a second landmark with the same name (axe
 * landmark-unique), so it stays a plain focusable scroller instead.
 */
export const EnclosingLandmark = createContext<string | undefined>(undefined);

/** Role and name for a table's horizontal scroll container. */
export function useScrollRegion(caption: string, enabled = true) {
  const enclosing = useContext(EnclosingLandmark);
  return enabled && caption !== enclosing
    ? { role: 'region' as const, 'aria-label': caption }
    : {};
}
