'use client';

import { useSyncExternalStore } from 'react';
import { adaHandlesEnabled } from '@/lib/adaHandleSwitch';
import {
  canShowAdaHandles,
  subscribePreferences,
} from '@/lib/preferences/store';

// Check the live value before dispatching delayed passive lookups or retries.
export function getShowAdaHandles() {
  return adaHandlesEnabled() && canShowAdaHandles(true);
}

const getClientShowAdaHandles = () =>
  adaHandlesEnabled() && canShowAdaHandles();
const getServerShowAdaHandles = () => false;

// Explicit handle searches do not use this passive visibility gate.
export function useShowAdaHandles() {
  return useSyncExternalStore(
    subscribePreferences,
    getClientShowAdaHandles,
    getServerShowAdaHandles,
  );
}
