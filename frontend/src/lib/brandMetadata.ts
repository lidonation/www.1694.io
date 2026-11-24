import type { Metadata } from 'next';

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
