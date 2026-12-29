// @vitest-environment node
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { GET } from '@/app/api/missing-asset/route';
import nextConfig from '../../../next.config';

const frontend = path.resolve(__dirname, '../../..');

async function missingFileRewrites() {
  const rewrites = await nextConfig.rewrites?.();
  if (!rewrites || Array.isArray(rewrites))
    throw new Error('Rewrites must run after real files');
  // Only the service worker is answered before real files (#895).
  expect(rewrites).toEqual({
    beforeFiles: [
      { source: '/push-worker.js', destination: '/api/push-worker' },
    ],
    afterFiles: expect.any(Array),
  });
  return rewrites.afterFiles ?? [];
}

describe('a script, style or image this build does not have', () => {
  test('answers 404 that no browser or CDN may keep', () => {
    const response = GET();
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toMatch(/^text\/plain/);
  });

  test.each(['_next/static', 'images', 'img', 'svgs'])(
    'is routed there from /%s after real files and before the locale pages',
    async (folder) => {
      expect(await missingFileRewrites()).toContainEqual({
        source: `/${folder}/:path*`,
        destination: '/api/missing-asset',
      });
    },
  );

  test('covers every public folder, and none that is also a page', async () => {
    const folders = readdirSync(path.join(frontend, 'public'), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    const sources = (await missingFileRewrites()).map(({ source }) => source);
    expect(sources).toEqual(
      ['_next/static', ...folders].map((folder) => `/${folder}/:path*`),
    );
    for (const folder of folders)
      expect(existsSync(path.join(frontend, 'src/app', folder))).toBe(false);
  });
});
