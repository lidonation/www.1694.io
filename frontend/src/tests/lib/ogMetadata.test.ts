import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { locales } from '@/constants/locales';
import {
  OG_FALLBACK_IMAGE,
  ogLearnImage,
  resolveOgImage,
  type OgImageType,
} from '@/lib/ogImage';
import {
  OG_LOCALES,
  OG_TYPE_NAMES,
} from '../../../../packages/og-queue/src/og-types';
import { defaultOgMetadata, publicOgMetadata } from '@/lib/publicMetadata';

const base = {
  locale: 'en' as const,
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
    images: [resolveOgImage({ type: 'drep', hash: 'abc' }, 'en')],
  });
  expect(meta.twitter).toMatchObject({
    card: 'summary_large_image',
    title: base.title,
    images: [resolveOgImage({ type: 'drep', hash: 'abc' }, 'en')],
  });
});

test('an object with no stored image hash uses the fallback', () => {
  expect(resolveOgImage({ type: 'drep' }, 'en')).toEqual(OG_FALLBACK_IMAGE);
  expect(resolveOgImage({ type: 'drep', hash: null }, 'en')).toEqual(
    OG_FALLBACK_IMAGE,
  );
  expect(resolveOgImage(null, 'en')).toEqual(OG_FALLBACK_IMAGE);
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
  const metadata = defaultOgMetadata('en');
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

test('a registered type links its own content-addressed image with no per-type code', () => {
  const request = {
    type: 'dummy' as OgImageType,
    id: 'obj#1',
    hash: 'abc123',
    alt: 'Dummy object',
  };
  expect(resolveOgImage(request, 'en', ['dummy'])).toEqual({
    url: '/og/dummy/obj%231/abc123.png',
    width: 1200,
    height: 630,
    alt: 'Dummy object',
  });
  const meta = publicOgMetadata({ ...base, image: request });
  // Not in the shared registry, so the live helper keeps the fallback.
  expect(OG_TYPE_NAMES).not.toContain('dummy');
  expect(meta.openGraph?.images).toEqual([OG_FALLBACK_IMAGE]);
});

test('an object without an id or hash, or of an unregistered type, keeps the fallback', () => {
  expect(resolveOgImage({ type: 'drep', hash: 'abc' }, 'en', ['drep'])).toEqual(
    OG_FALLBACK_IMAGE,
  );
  expect(resolveOgImage({ type: 'drep', id: 'd1' }, 'en', ['drep'])).toEqual(
    OG_FALLBACK_IMAGE,
  );
  expect(
    resolveOgImage({ type: 'drep', id: 'd1', hash: 'abc' }, 'en', ['note']),
  ).toEqual(OG_FALLBACK_IMAGE);
});

test.each([
  ['en', 'en_US'],
  ['de', 'de_DE'],
  ['ja', 'ja_JP'],
  ['sw', 'sw_KE'],
  ['zh', 'zh_CN'],
  ['vi', 'vi_VN'],
] as const)('%s pages declare their language as %s', (locale, tag) => {
  expect(publicOgMetadata({ ...base, locale }).openGraph).toMatchObject({
    locale: tag,
  });
  expect(defaultOgMetadata(locale).openGraph).toMatchObject({ locale: tag });
});

test('a translated page links the image in its own language', () => {
  const image = { type: 'drep' as const, id: 'd1', hash: 'abc' };
  expect(
    publicOgMetadata({ ...base, locale: 'ja', image }).openGraph?.images,
  ).toMatchObject([{ url: '/og/drep/d1/abc.ja.png' }]);
  expect(publicOgMetadata({ ...base, image }).openGraph?.images).toMatchObject([
    { url: '/og/drep/d1/abc.png' },
  ]);
});

test.each(locales.variants)(
  'the %s learn card ships as a 1200x630 PNG',
  (locale) => {
    const png = readFileSync(
      join(process.cwd(), 'public', ogLearnImage(locale, '').url),
    );
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  },
);

test('every site language has its own images', () => {
  expect([...OG_LOCALES].sort()).toEqual([...locales.variants].sort());
});
