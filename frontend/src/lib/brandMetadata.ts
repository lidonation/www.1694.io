import type { Metadata } from 'next';

export const siteName = '1694.io';

/** Branded document title, matching the locale layout's title template. */
export const siteTitle = (title: string) => `${title} | ${siteName}`;

export const brandMetadata = {
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      {
        url: '/favicon.ico',
        sizes: '16x16 32x32 48x48',
        type: 'image/x-icon',
      },
    ],
    apple: [
      { url: '/icons/1694-180.png', sizes: '180x180', type: 'image/png' },
    ],
  },
} satisfies Pick<Metadata, 'icons' | 'manifest'>;
