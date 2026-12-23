import { getTranslations } from 'next-intl/server';
import { SurveyBuilder } from '@/components/surveys/SurveyBuilder';

export async function generateMetadata() {
  const t = await getTranslations('surveyBuilder');
  return { title: t('create'), robots: { index: false, follow: false } };
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string | string[] }>;
}) {
  const { draft } = await searchParams;
  return (
    <SurveyBuilder draftHash={typeof draft === 'string' ? draft : undefined} />
  );
}
