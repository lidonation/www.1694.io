'use client';

import dynamic from 'next/dynamic';

/** The timeline sits below the first view, so its code starts on its own. */
export const HomeActivityEntry = dynamic(() =>
  import('./HomeActivity').then((module) => module.HomeActivity),
);
