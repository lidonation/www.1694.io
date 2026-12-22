import { createTranslator } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { generateMetadata } from '@/app/[locale]/sitemap/page';
import en from '../../../messages/en.json';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace: 'sitemapPage';
  }) => createTranslator({ locale, namespace, messages: en }),
}));

const metadata = (locale: string) =>
  generateMetadata({ params: Promise.resolve({ locale }) });

test('only the English sitemap page is indexed', async () => {
  expect(await metadata('en')).toMatchObject({
    title: en.sitemapPage.title,
    alternates: { canonical: 'https://www.1694.io/en/sitemap' },
    robots: { index: true, follow: true },
  });
  expect(await metadata('de')).toMatchObject({
    alternates: { canonical: 'https://www.1694.io/de/sitemap' },
    robots: { index: false, follow: true },
  });
});
