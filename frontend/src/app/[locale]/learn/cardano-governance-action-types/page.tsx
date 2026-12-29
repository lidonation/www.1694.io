import { OfflineCopy } from '@/components/offline/OfflineCopy';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { ActionTypes } from '@/components/learn/ActionTypes';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { isLocale } from '@/constants/locales';
import { editorialMetadata, isEditorialIndexed } from '@/lib/editorialMetadata';
import { actionTypes } from '@/lib/governanceActionParams';
import { actionTypeRules } from '@/lib/governanceActionTypes';
import { actionTypesData } from '@/lib/webpageStructuredData';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return editorialMetadata((await params).locale, 'actionTypes');
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [t, reference] = await Promise.all([
    getTranslations({ locale, namespace: 'actionTypesPage' }),
    getTranslations({ locale, namespace: 'governanceReference' }),
  ]);
  const definitions = actionTypes.map((type) => ({
    type,
    // The words of the badge on the action page.
    name: reference(`type.${actionTypeKeys[type]}`),
    what: t(`what.${type}`),
    votes: t(`votes.${actionTypeRules[type].votes}`),
    effect: t(`effect.${actionTypeRules[type].effect}`),
  }));
  return (
    <>
      <WebpageJsonLd
        data={actionTypesData(
          locale,
          isEditorialIndexed(locale, 'actionTypes'),
          {
            home: t('home'),
            learn: t('learn'),
            title: t('title'),
            lead: t('lead'),
          },
          definitions,
        )}
      />
      <OfflineCopy />
      <ActionTypes definitions={definitions} />
    </>
  );
}
