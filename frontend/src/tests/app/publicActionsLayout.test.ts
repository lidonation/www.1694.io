import { expect, test, vi } from 'vitest';
import * as mainLayout from '@/app/[locale]/layout';
import * as publicActionsLayout from '@/app/(public-actions)/[locale]/layout';
import { locales } from '@/constants/locales';
import { brandMetadata } from '@/lib/brandMetadata';
import { OG_FALLBACK_IMAGE } from '@/lib/ogImage';
import { publicOrigin } from '@/lib/publicMetadata';

vi.mock('@/assets/fonts', () => ({ getFontVariables: async () => '' }));

test('governance action pages share the main locale layout metadata', () => {
  expect(mainLayout.generateMetadata).toBeTypeOf('function');
  expect(publicActionsLayout.generateMetadata).toBe(
    mainLayout.generateMetadata,
  );
});

test.each(locales.variants)(
  '%s: relative card images resolve against the public origin',
  async (locale) => {
    const metadata = await publicActionsLayout.generateMetadata({
      params: Promise.resolve({ locale }),
    });
    expect(metadata.metadataBase.origin).toBe(publicOrigin());
    expect(metadata).toMatchObject({
      ...brandMetadata,
      title: { default: '1694.io', template: '%s | 1694.io' },
      openGraph: { images: [OG_FALLBACK_IMAGE] },
      twitter: { images: [OG_FALLBACK_IMAGE] },
    });
  },
);
