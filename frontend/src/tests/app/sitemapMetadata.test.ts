import { createTranslator } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { generateMetadata as earlyTreasury } from '@/app/[locale]/analytics/treasury-before-governance/page';
import { generateMetadata as agents } from '@/app/[locale]/learn/ai-agents/page';
import { generateMetadata as api } from '@/app/[locale]/learn/api/page';
import { generateMetadata as roadmap } from '@/app/[locale]/roadmap/page';
import { generateMetadata as sitemap } from '@/app/[locale]/sitemap/page';
import en from '../../../messages/en.json';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace: 'sitemapPage' | 'roadmapPage' | 'agentsPage' | 'apiDocsPage';
  }) => createTranslator({ locale, namespace, messages: en }),
}));

test.each([
  ['sitemap', sitemap, en.sitemapPage.title],
  ['roadmap', roadmap, en.roadmapPage.title],
  [
    'analytics/treasury-before-governance',
    earlyTreasury,
    en.earlyTreasury.title,
  ],
  ['learn/ai-agents', agents, en.agentsPage.title],
  ['learn/api', api, en.apiDocsPage.title],
])('only the English %s page is indexed', async (path, page, title) => {
  const metadata = (locale: string) =>
    page({ params: Promise.resolve({ locale }) });
  expect(await metadata('en')).toMatchObject({
    title,
    alternates: { canonical: `https://www.1694.io/en/${path}` },
    robots: { index: true, follow: true },
  });
  expect(await metadata('de')).toMatchObject({
    alternates: { canonical: `https://www.1694.io/de/${path}` },
    robots: { index: false, follow: true },
  });
});
