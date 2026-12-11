'use client';
import { useSyncExternalStore } from 'react';

const SERVER_WIDTH = 1920;

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

const pagePaddingFor = (screenWidth: number) =>
  screenWidth < 768
    ? 2
    : screenWidth < 1024
      ? 6
      : screenWidth < 1440
        ? 8
        : screenWidth < 1920
          ? 10
          : 37;

export const useScreenDimension = () => {
  const screenWidth = useSyncExternalStore(
    subscribe,
    () => window.innerWidth,
    () => SERVER_WIDTH,
  );

  return {
    screenWidth,
    isMobile: screenWidth < 768,
    pagePadding: pagePaddingFor(screenWidth),
  };
};
