import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { isLocale, type Locale } from '@/constants/locales';
import { getOgImageHash } from '@/services/requests/ogImages';
import { siteTitle } from './brandMetadata';
import { actionTypesPath } from './governanceActionTypes';
import { ogLearnImage } from './ogImage';
import {
  publicCanonical,
  publicOgMetadata,
  publicRouteMetadata,
} from './publicMetadata';

const pages = {
  home: {
    path: '/',
    title: 'homeOpening.title',
    description: 'homeOpening.sentence',
    // The daily-rendered home card (#801); branded card until one is stored.
    og: 'section',
  },
  aboutDreps: {
    path: '/dreps',
    title: 'learn.aboutDreps.title',
    description: 'learn.aboutDreps.lead',
    og: 'learn',
  },
  constitution: {
    path: '/learn/cardano-governance-constitution',
    title: 'constitution.reader.title',
    description: 'constitution.reader.lead',
    og: 'learn',
  },
  actionTypes: {
    path: actionTypesPath,
    title: 'actionTypesPage.title',
    description: 'actionTypesPage.lead',
    og: 'learn',
    // The translations are unreviewed, so only English is indexed, as in sitemap.xml.
    englishOnly: true,
  },
  cip1694: {
    path: '/learn/cip-1694',
    title: 'learn.cip1694',
    description: 'cipReader.subtitle',
    og: 'learn',
  },
} as const;

export const isEditorialIndexed = (locale: Locale, page: keyof typeof pages) =>
  locale === 'en' || !('englishOnly' in pages[page]);

export async function editorialMetadata(
  locale: string,
  page: keyof typeof pages,
): Promise<Metadata> {
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale });
  const content = pages[page];
  const title = siteTitle(t(content.title));
  const description = t(content.description);
  const route = publicRouteMetadata(locale, content.path, {
    query: '',
    indexable: isEditorialIndexed(locale, page),
  });
  const hash =
    content.og === 'section'
      ? await getOgImageHash('section', page, locale)
      : null;
  return {
    title: { absolute: title },
    description,
    ...route,
    ...publicOgMetadata({
      locale,
      title,
      description,
      url: publicCanonical(locale, content.path),
      ...(content.og === 'learn'
        ? { card: ogLearnImage(locale, title) }
        : { image: { type: 'section', id: page, hash, alt: title } }),
    }),
  };
}
