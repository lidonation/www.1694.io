'use client';
import { useMemo } from 'react';
import { captureDraftKey } from '@/lib/accountDrafts';

// The wallet context is remounted for each identity, including signed-out browsing.
export function useAccountDraftKey() {
  return useMemo(() => captureDraftKey(), []);
}
