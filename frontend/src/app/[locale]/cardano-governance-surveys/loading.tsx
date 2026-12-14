import { getLocale, getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { ActionListLoading } from '@/components/governance/ActionListLoading';
import { SurveyListFrame } from '@/components/surveys/SurveyListFrame';

export default async function Loading() {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations({ locale, namespace: 'surveyList' });
  const shell = await getTranslations({ locale, namespace: 'shell' });
  return (
    <>
      <SurveyListFrame home={shell('home')} title={t('title')} />
      <ActionListLoading label={t('loading')} />
    </>
  );
}
