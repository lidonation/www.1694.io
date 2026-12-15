import { getTranslations } from 'next-intl/server';
import { SurveyLinkPage } from '@/components/surveys/SurveyLinkPage';
import { surveyLinkReference } from '@/services/requests/surveyLinks';

export async function generateMetadata() {
  const t = await getTranslations('surveyLinks');
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tx?: string | string[]; index?: string | string[] }>;
}) {
  const { tx, index } = await searchParams;
  const reference = surveyLinkReference.safeParse({
    tx: typeof tx === 'string' ? tx.toLowerCase() : undefined,
    index:
      typeof index === 'string' && /^\d{1,5}$/.test(index)
        ? Number(index)
        : undefined,
  });
  return <SurveyLinkPage reference={reference.data} />;
}
