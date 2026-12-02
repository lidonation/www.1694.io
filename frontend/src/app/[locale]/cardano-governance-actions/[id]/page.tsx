import { notFound, permanentRedirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import { GovernanceActionError } from '@/components/governance/GovernanceActionError';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import {
  actionFrameLabels,
  actionFrameMetadata,
  readActionFrame,
} from '@/lib/governanceActionPage';
import { governanceActionPath } from '@/lib/governanceActionRoute';

type Props = { params: Promise<{ locale: Locale; id: string }> };
export async function generateMetadata({ params }: Props) {
  const { locale, id } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  const action = await readActionFrame(id);
  const title =
    action.kind === 'ok'
      ? action.data.title || t('actionTitle')
      : t(action.kind === 'not-found' ? 'notFound' : 'unavailable');
  return actionFrameMetadata(
    locale,
    title,
    `/${canonicalGovernanceActionId(id) ?? encodeURIComponent(id)}`,
  );
}
export default async function Page({ params }: Props) {
  const { locale, id } = await params;
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) notFound();
  if (canonical !== id)
    permanentRedirect(`/${locale}${governanceActionPath}/${canonical}`);
  const action = await readActionFrame(canonical);
  if (action.kind === 'not-found') notFound();
  if (action.kind === 'unavailable')
    return <GovernanceActionError status={503} />;
  const labels = await actionFrameLabels(locale);
  return (
    <GovernanceActionFrame
      kind="action"
      title={action.data.title || labels.action}
      actionTitle={action.data.title}
      labels={labels}
    />
  );
}
