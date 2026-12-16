import { cache } from 'react';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { SurveyList } from '@/components/surveys/SurveyList';
import { SurveyListFrame } from '@/components/surveys/SurveyListFrame';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import {
  DEFAULT_SURVEY_ORDER,
  parseSurveyListParams,
  surveyFiltered,
  writeSurveyListParams,
  type SurveySearchParams,
} from '@/lib/surveyListParams';
import { getSurveys } from '@/services/requests/surveys';

type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<SurveySearchParams>;
};

/** One read per request; "Created by me" needs the browser's cookies, so it reads there. */
const readFirstPage = cache(async (query: string) => {
  const state = parseSurveyListParams(new URLSearchParams(query));
  if (state.mine || state.source === 'govtool') return undefined;
  // As the action list: a slow chain reader leaves the read to the browser.
  const read = await getSurveys(state, { timeoutMs: 5_000 });
  return read.kind === 'ok' ? read.data : undefined;
});

export async function generateMetadata({ params, searchParams }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'surveyList' });
  const state = parseSurveyListParams(await searchParams);
  const query = writeSurveyListParams(state).toString();
  // Only the unfiltered English list with rows is indexed: a filtered view is
  // for sharing, and a failed read must never be indexed as the page.
  const indexable =
    locale === 'en' &&
    !surveyFiltered(state) &&
    state.order === DEFAULT_SURVEY_ORDER &&
    Boolean((await readFirstPage(query))?.data.length);
  return {
    title: t('title'),
    ...publicRouteMetadata(locale, '/cardano-governance-surveys', {
      query,
      indexable,
    }),
  };
}

export default async function Page({ params, searchParams }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'surveyList' });
  const shell = await getTranslations({ locale, namespace: 'shell' });
  const state = parseSurveyListParams(await searchParams);
  const initial = await readFirstPage(writeSurveyListParams(state).toString());
  return (
    <>
      <SurveyListFrame home={shell('home')} title={t('title')} />
      <SurveyList state={state} initial={initial} />
    </>
  );
}
