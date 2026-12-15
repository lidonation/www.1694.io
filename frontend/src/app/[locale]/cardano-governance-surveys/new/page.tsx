import { getTranslations } from 'next-intl/server';
import { SurveyBuilder } from '@/components/surveys/SurveyBuilder';

export async function generateMetadata() {
  const t = await getTranslations('surveyBuilder');
  return { title: t('create'), robots: { index: false, follow: false } };
}

export default function Page() {
  return <SurveyBuilder />;
}
