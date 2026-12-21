import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { OG_FALLBACK_IMAGE, resolveOgImage } from '@/lib/ogImage';
import { defaultOgMetadata, publicOgMetadata } from '@/lib/publicMetadata';

const base = {
  title: 'Alice | 1694.io',
  description: 'DRep profile',
  url: 'https://www.1694.io/en/dreps/alice',
};

test('a readable object gets a large card with the resolved image and canonical URL', () => {
  const meta = publicOgMetadata({
    ...base,
    type: 'profile',
    image: { type: 'drep', hash: 'abc' },
  });
  expect(meta.openGraph).toMatchObject({
    title: base.title,
    description: base.description,
    url: base.url,
    type: 'profile',
    siteName: '1694.io',
    images: [resolveOgImage({ type: 'drep', hash: 'abc' })],
  });
  expect(meta.twitter).toMatchObject({
    card: 'summary_large_image',
    title: base.title,
    images: [resolveOgImage({ type: 'drep', hash: 'abc' })],
  });
});

test('an object with no stored image hash uses the fallback', () => {
  expect(resolveOgImage({ type: 'drep' })).toEqual(OG_FALLBACK_IMAGE);
  expect(resolveOgImage({ type: 'drep', hash: null })).toEqual(
    OG_FALLBACK_IMAGE,
  );
  expect(resolveOgImage()).toEqual(OG_FALLBACK_IMAGE);
});

test('a private object gets the generic card and never its own image', () => {
  const meta = publicOgMetadata({
    ...base,
    image: { type: 'note', hash: 'secret-hash', alt: 'Private title' },
    readable: false,
  });
  expect(meta.openGraph?.images).toEqual([OG_FALLBACK_IMAGE]);
  expect(meta.twitter?.images).toEqual([OG_FALLBACK_IMAGE]);
  expect(JSON.stringify(meta)).not.toMatch(/secret-hash|Private title/);
});

test('the site default is the fallback large card', () => {
  const metadata = defaultOgMetadata;
  expect(metadata.openGraph.images).toEqual([OG_FALLBACK_IMAGE]);
  expect(metadata.twitter).toMatchObject({
    card: 'summary_large_image',
    images: [OG_FALLBACK_IMAGE],
  });
});

test('the fallback image ships as a 1200x630 PNG', () => {
  const png = readFileSync(
    join(process.cwd(), 'public', OG_FALLBACK_IMAGE.url),
  );
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});
