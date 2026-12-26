'use client';
import { useSyncExternalStore } from 'react';
import { screenQuery } from '@/lib/screenQuery';

const mobile = screenQuery('(width < 768px)');
const belowDesktop = screenQuery('(width < 1024px)');
const onServer = () => false;

export const useScreenDimension = () => ({
  isMobile: useSyncExternalStore(mobile.subscribe, mobile.matches, onServer),
  isDesktop: !useSyncExternalStore(
    belowDesktop.subscribe,
    belowDesktop.matches,
    onServer,
  ),
});
