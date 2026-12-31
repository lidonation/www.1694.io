'use client';

import { useEffect } from 'react';
import { savedPageShown } from '@/lib/offline/savedView';
import { savePage } from '@/lib/offline/visit';

/**
 * Goes in a listed page once its main content was found (#897). It lets the
 * worker save the page. Give it a key where the address can change in place.
 */
export function OfflineCopy({
  final = false,
  deadline,
  stale = false,
  missing = false,
}: {
  /** Nothing on the page can change any more, so it keeps as long as text. */
  final?: boolean;
  /** Figures are hidden from this time on, because the vote has closed. */
  deadline?: string | null;
  stale?: boolean;
  /** Something on the page could not be read from another site. */
  missing?: boolean;
}) {
  useEffect(() => {
    savedPageShown(stale);
    savePage(location.pathname + location.search);
  }, [stale]);
  return (
    <span
      hidden
      data-offline-copy={final ? 'final' : 'open'}
      data-offline-deadline={deadline ?? undefined}
      data-offline-missing={missing ? '' : undefined}
    />
  );
}

/** The record was not found. The worker asks again and deletes an earlier copy. */
export function OfflineGone() {
  useEffect(() => savePage(location.pathname + location.search), []);
  return null;
}

/** Links to a DRep open a tab that is never saved, so its Profile is saved too. */
export function OfflineStandIn({ path }: { path: string }) {
  useEffect(() => savePage(path), [path]);
  return null;
}
