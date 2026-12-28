'use client';

import dynamic from 'next/dynamic';

/**
 * Still server-rendered, but each part has its own script and Suspense
 * boundary, so the browser starts them in separate short tasks instead of one
 * that blocks taps and scrolling on a slow phone.
 */
export const ShellHeader = dynamic(() =>
  import('@/components/atoms/Header').then((module) => module.Header),
);

export const ShellFooter = dynamic(() =>
  import('./FooterWithFeedback').then((module) => module.FooterWithFeedback),
);
