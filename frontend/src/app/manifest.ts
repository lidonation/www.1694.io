import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: '1694.io',
    short_name: '1694.io',
    description: 'The independent public record of Cardano representatives.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#F6F7FB',
    theme_color: '#0033AD',
    icons: [
      {
        src: '/icons/1694-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/1694-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],
  };
}
