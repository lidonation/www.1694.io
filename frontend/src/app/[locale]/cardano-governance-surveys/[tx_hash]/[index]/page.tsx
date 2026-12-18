import { Suspense } from 'react';
import { SurveyPage } from '@/components/surveys/SurveyPage';
import { SurveyDetailLoading } from '@/components/surveys/SurveyDetailLoading';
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
  return <SurveyPage result={await readSurvey(txHash, index)} />;
}
