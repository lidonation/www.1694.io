// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { GET } from '@/app/api/missing-asset/route';
import nextConfig from '../../../next.config';

describe('a script or style file this build does not have', () => {
  test('answers 404 that no browser or CDN may keep', async () => {
    const response = GET();
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toMatch(/^text\/plain/);
  });

  test('is routed there after real files and before the locale pages', async () => {
    expect(await nextConfig.rewrites?.()).toEqual({
      afterFiles: [
        {
          source: '/_next/static/:path*',
          destination: '/api/missing-asset',
        },
      ],
    });
  });
});
