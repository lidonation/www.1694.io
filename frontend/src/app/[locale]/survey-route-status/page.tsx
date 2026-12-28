import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SurveyFailure } from '@/components/surveys/SurveyFailure';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'surveyDetail' });
  return { title: t('notFound'), robots: { index: false, follow: true } };
}

/** The loopback page behind a missing survey's 404 (surveyRouteResponse). */
export default function SurveyRouteStatus() {
  return <SurveyFailure kind="not-found" />;
}
