'use client';

import { useSyncExternalStore } from 'react';
import {
  canShowAdaHandles,
  subscribePreferences,
} from '@/lib/preferences/store';

// Check the live value before dispatching delayed passive lookups or retries.
export function getShowAdaHandles() {
  return canShowAdaHandles(true);
}

const getServerShowAdaHandles = () => false;

// Explicit handle searches do not use this passive visibility gate.
export function useShowAdaHandles() {
  return useSyncExternalStore(
    subscribePreferences,
    canShowAdaHandles,
    getServerShowAdaHandles,
  );
}
