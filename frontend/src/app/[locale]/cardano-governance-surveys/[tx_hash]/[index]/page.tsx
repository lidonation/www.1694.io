import type { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { SurveyPage } from '@/components/surveys/SurveyPage';
import { SurveyDetailLoading } from '@/components/surveys/SurveyDetailLoading';
import { readSurvey, surveyReference } from '@/services/requests/surveyDetail';
import { getOgImageHash } from '@/services/requests/ogImages';
import {
  metaDescription,
  publicCanonical,
  publicOgMetadata,
} from '@/lib/publicMetadata';
import { isLocale } from '@/constants/locales';
import { notFound, permanentRedirect } from 'next/navigation';

type Props = {
  params: Promise<{ locale: string; tx_hash: string; index: string }>;
};

/** One read per request, shared by the metadata and the page. */
const readSurveyOnce = cache(readSurvey);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, tx_hash, index } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'surveyDetail' });
  const reference = surveyReference(tx_hash, index);
  if (!reference) return { title: t('notFound') };
  // The OG queue keys a survey as `<tx hash>#<index>` (#797).
  const id = reference.replace('/', '#');
  // Read beside the record, so the page waits for the slower of the two only.
  const [read, hash] = await Promise.all([
    readSurveyOnce(tx_hash, index),
    getOgImageHash('survey', id, locale),
  ]);
  if (read.kind !== 'ok')
    return { title: t(read.kind === 'not-found' ? 'notFound' : 'unavailable') };
  const { survey, presentation } = read;
  const verified = presentation.status === 'verified' ? presentation : null;
  const title =
    survey.title?.trim() || verified?.document.title?.trim() || t('untitled');
  const description = metaDescription(
    survey.description ?? verified?.document.description ?? null,
  );
  return {
    title,
    ...(description && { description }),
    // The survey's rendered card once one is stored; else the branded one.
    ...publicOgMetadata({
      locale,
      title,
      description,
      url: publicCanonical(locale, `/cardano-governance-surveys/${reference}`),
      type: 'article',
      image: { type: 'survey', id, hash, alt: title },
    }),
  };
}

export default async function Page({ params }: Props) {
  const { locale, tx_hash, index } = await params;
  if (!isLocale(locale)) notFound();
  const canonical = surveyReference(tx_hash, index);
  if (canonical && canonical !== `${tx_hash}/${index}`)
    permanentRedirect(`/${locale}/cardano-governance-surveys/${canonical}`);
  return (
    <Suspense fallback={<SurveyDetailLoading />}>
      <SurveyDetail txHash={tx_hash} index={index} />
    </Suspense>
  );
}

async function SurveyDetail({
  txHash,
  index,
}: {
  txHash: string;
  index: string;
}) {
  return <SurveyPage result={await readSurveyOnce(txHash, index)} />;
}
