import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import manifest from '@/app/manifest';
import { brandMetadata, siteName, siteTitle } from '@/lib/brandMetadata';

test('manifest has same-origin launch scope and the approved install icons', () => {
  const data = manifest();
  expect(data.name).toBe('1694.io');
  expect(data.short_name).toBe('1694.io');
  expect(data.start_url).toBe('/');
  expect(data.scope).toBe('/');
  expect(data.display).toBe('standalone');
  expect(data.icons).toEqual([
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
  ]);
});

test.each([180, 192, 512])(
  'ships the approved %d px PNG unmodified',
  (size) => {
    const png = readFileSync(`public/icons/1694-${size}.png`);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(size);
    expect(png.readUInt32BE(20)).toBe(size);
    expect(
      png.equals(
        readFileSync(
          `../docs/specs/ui-ux/assets/brand/1694-symbol-${size}.png`,
        ),
      ),
    ).toBe(true);
  },
);

test('browser favicon contains the dedicated 16, small 32 and full 48 px marks', () => {
  const ico = readFileSync('public/favicon.ico');
  expect(ico.readUInt16LE(2)).toBe(1);
  expect(ico.readUInt16LE(4)).toBe(3);
  const sizes = [0, 1, 2].map((i) => ico[6 + i * 16]);
  expect(sizes).toEqual([16, 32, 48]);
  for (const [i, size] of sizes.entries()) {
    const offset = ico.readUInt32LE(6 + i * 16 + 12);
    const length = ico.readUInt32LE(6 + i * 16 + 8);
    const approved = {
      16: '1694-favicon-16.png',
      32: '1694-symbol-small-32.png',
      48: '1694-symbol-48.png',
    }[size];
    expect(
      ico
        .subarray(offset, offset + length)
        .equals(readFileSync(`../docs/specs/ui-ux/assets/brand/${approved}`)),
    ).toBe(true);
  }
});

test('Next layout uses the icon/manifest metadata with no stale file override', () => {
  expect(brandMetadata.manifest).toBe('/manifest.webmanifest');
  expect(brandMetadata.icons).toEqual({
    icon: [
      { url: '/favicon.ico', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
    ],
    apple: [
      { url: '/icons/1694-180.png', sizes: '180x180', type: 'image/png' },
    ],
  });
  expect(readFileSync('src/app/[locale]/layout.jsx', 'utf8')).toContain(
    '...brandMetadata',
  );
  expect(existsSync('src/app/favicon.ico')).toBe(false);
});

test('one site name feeds the manifest and every branded page title', () => {
  expect(siteName).toBe('1694.io');
  expect(siteTitle('Home')).toBe('Home | 1694.io');
  expect(siteTitle('%s')).toBe('%s | 1694.io');
});
