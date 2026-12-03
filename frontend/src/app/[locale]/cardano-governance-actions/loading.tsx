import { getLocale, getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { ActionListPending } from '@/components/governance/ActionListPending';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import { actionFrameLabels } from '@/lib/governanceActionPage';

export default async function Loading() {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  return (
    <>
      <GovernanceActionFrame
        kind="list"
        title={t('listTitle')}
        labels={await actionFrameLabels(locale)}
      />
      <ActionListPending network={CONFIGURED_NETWORK} />
    </>
  );
}
