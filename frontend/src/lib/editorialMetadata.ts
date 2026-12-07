import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { isLocale } from '@/constants/locales';
import { constitutionReaderCopy } from './constitutionReaderMessages';
import { siteTitle } from './brandMetadata';
import { publicRouteMetadata } from './publicMetadata';

const pages = {
  home: {
    path: '/',
    title: 'homeOpening.title',
    description: 'homeOpening.sentence',
  },
  aboutDreps: {
    path: '/dreps',
    title: 'learn.aboutDreps.title',
    description: 'learn.aboutDreps.lead',
  },
  constitution: {
    path: '/learn/cardano-governance-constitution',
    copy: constitutionReaderCopy,
  },
  cip1694: {
    path: '/learn/cip-1694',
    title: 'learn.cip1694',
    description: 'cipReader.subtitle',
  },
} as const;

export async function editorialMetadata(
  locale: string,
  page: keyof typeof pages,
): Promise<Metadata> {
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale });
  const content = pages[page];
  const copy =
    'copy' in content
      ? content.copy
      : { title: t(content.title), description: t(content.description) };
  return {
    title: { absolute: siteTitle(copy.title) },
    description: copy.description,
    ...publicRouteMetadata(locale, content.path),
  };
}
