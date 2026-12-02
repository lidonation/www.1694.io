import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import {
  actionFrameLabels,
  actionFrameMetadata,
} from '@/lib/governanceActionPage';
import {
  parseActionListParams,
  writeActionListParams,
  type ActionSearchParams,
} from '@/lib/governanceActionParams';

type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<ActionSearchParams>;
};
export async function generateMetadata({ params, searchParams }: Props) {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  const { state } = parseActionListParams(await searchParams);
  return actionFrameMetadata(
    locale,
    t('listTitle'),
    '',
    writeActionListParams(state).toString(),
  );
}
export default async function Page({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  return (
    <GovernanceActionFrame
      kind="list"
      title={t('listTitle')}
      labels={await actionFrameLabels(locale)}
    />
  );
}
