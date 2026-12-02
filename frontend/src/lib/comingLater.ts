import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { headerDestinations as routes } from '@/components/layout/header.types';
import type { ComingLaterProps } from '@/components/layout/comingLater.types';

export type ComingLaterPage =
  'analytics' | 'pulse' | 'constitution' | 'onChain' | 'mbos' | 'entities';

export async function comingLaterMetadata(
  locale: string,
  page: ComingLaterPage,
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'shell' });
  return { title: t(page), robots: { index: false, follow: true } };
}

export async function getComingLaterProps(
  page: ComingLaterPage,
): Promise<ComingLaterProps> {
  const t = await getTranslations();
  const title = t(`shell.${page}`);
  return {
    title,
    description: t(`comingLater.${page}`),
    badge: t('comingLater.badge'),
    homeLabel: t('comingLater.home'),
    breadcrumbs: [
      { label: t('shell.home'), href: routes.home },
      { label: title },
    ],
  };
}
