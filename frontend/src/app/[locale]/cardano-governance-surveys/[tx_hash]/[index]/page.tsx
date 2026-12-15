import { SurveyPage } from '@/components/surveys/SurveyPage';
import { readSurvey, surveyReference } from '@/services/requests/surveyDetail';
import { isLocale } from '@/constants/locales';
import { notFound, permanentRedirect } from 'next/navigation';

type Props = {
  params: Promise<{ locale: string; tx_hash: string; index: string }>;
};

export default async function Page({ params }: Props) {
  const { locale, tx_hash, index } = await params;
  if (!isLocale(locale)) notFound();
  const canonical = surveyReference(tx_hash, index);
  if (canonical && canonical !== `${tx_hash}/${index}`)
    permanentRedirect(`/${locale}/cardano-governance-surveys/${canonical}`);
  return <SurveyPage result={await readSurvey(tx_hash, index)} />;
}
