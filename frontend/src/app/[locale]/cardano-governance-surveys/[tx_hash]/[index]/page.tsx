import type { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { surveyDataset, surveySubject } from '@/lib/surveyStructuredData';
import { pageGraph } from '@/lib/webpageStructuredData';
import { sectionTrail } from '@/lib/pageTrails';
import { SurveyPage } from '@/components/surveys/SurveyPage';
import { surveyText } from '@/components/surveys/surveyPresentation';
import { SurveyDetailLoading } from '@/components/surveys/SurveyDetailLoading';
import {
  readSurvey,
  surveyReference,
  type SurveyPageRead,
} from '@/services/requests/surveyDetail';
import { getOgImageHash } from '@/services/requests/ogImages';
import {
  metaDescription,
  publicCanonical,
  publicOgMetadata,
} from '@/lib/publicMetadata';
import { headerDestinations } from '@/components/layout/header.types';
import { isLocale, type Locale } from '@/constants/locales';
import { notFound, permanentRedirect } from 'next/navigation';

type Props = {
  params: Promise<{ locale: string; tx_hash: string; index: string }>;
};

/** One read per request, shared by the metadata and the page. */
const readSurveyOnce = cache(readSurvey);

/** `reference` is `<tx hash>/<index>`. */
const surveyAddress = (reference: string) =>
  `${headerDestinations.surveys}/${reference}` as const;

type ReadSurvey = Extract<SurveyPageRead, { kind: 'ok' }>;

/** The author's title; undefined for an untitled survey. */
function surveyTitle({ survey, presentation }: ReadSurvey) {
  return (
    survey.title?.trim() ||
    (presentation.status === 'verified' &&
      presentation.document.title?.trim()) ||
    undefined
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, tx_hash, index } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'surveyDetail' });
  const reference = surveyReference(tx_hash, index);
  // The proxy answers a missing survey with a 404 (surveyRouteResponse). This
  // covers what it lets through: an in-app visit, or a read that failed.
  const robots = { index: false, follow: true };
  if (!reference) return { title: t('notFound'), robots };
  // The OG queue keys a survey as `<tx hash>#<index>` (#797).
  const id = reference.replace('/', '#');
  // Read beside the record, so the page waits for the slower of the two only.
  const [read, hash] = await Promise.all([
    readSurveyOnce(tx_hash, index),
    getOgImageHash('survey', id, locale),
  ]);
  if (read.kind !== 'ok')
    return {
      title: t(read.kind === 'not-found' ? 'notFound' : 'unavailable'),
      robots,
    };
  const { survey, presentation } = read;
  const verified = presentation.status === 'verified' ? presentation : null;
  const title = surveyTitle(read) ?? t('untitled');
  const description = metaDescription(
    survey.description ?? verified?.document.description ?? null,
  );
  const url = publicCanonical(locale, surveyAddress(reference));
  return {
    title,
    alternates: { canonical: url },
    ...(description && { description }),
    // The survey's rendered card once one is stored; else the branded one.
    ...publicOgMetadata({
      locale,
      title,
      description,
      url,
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
    permanentRedirect(`/${locale}${surveyAddress(canonical)}`);
  return (
    <Suspense fallback={<SurveyDetailLoading />}>
      <SurveyDetail locale={locale} txHash={tx_hash} index={index} />
    </Suspense>
  );
}

async function SurveyDetail({
  locale,
  txHash,
  index,
}: {
  locale: Locale;
  txHash: string;
  index: string;
}) {
  const read = await readSurveyOnce(txHash, index);
  if (read.kind !== 'ok') return <SurveyPage result={read} />;
  const { survey, presentation } = read;
  const t = await getTranslations({ locale, namespace: 'surveyDetail' });
  return (
    <>
      <WebpageJsonLd
        data={pageGraph({
          locale,
          path: surveyAddress(`${txHash}/${index}`),
          indexable: true,
          name: surveyText(survey, presentation).title || null,
          // Written by whoever asked, in a language we do not know.
          inLanguage: null,
          mainEntity: surveySubject(survey, presentation),
          related: [
            surveyDataset(survey, presentation, (title) => ({
              name: t('datasetName', { title }),
              description: t('datasetDescription', { title }),
            })),
          ],
          trail: sectionTrail(t('home'), t('survey')),
        })}
      />
      <SurveyPage result={read} />
    </>
  );
}
