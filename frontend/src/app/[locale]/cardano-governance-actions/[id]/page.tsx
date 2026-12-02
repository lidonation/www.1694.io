import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import { GovernanceActionError } from '@/components/governance/GovernanceActionError';
import {
  actionFrameLabels,
  actionFrameMetadata,
  actionPathSegment,
  loadActionFrame,
  readActionFrame,
} from '@/lib/governanceActionPage';

type Props = { params: Promise<{ locale: Locale; id: string }> };
export async function generateMetadata({ params }: Props) {
  const { locale, id } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  const action = await readActionFrame(id);
  let title = t(action.kind === 'not-found' ? 'notFound' : 'unavailable');
  if (action.kind === 'ok') title = action.data.title || t('actionTitle');
  return actionFrameMetadata(locale, title, actionPathSegment(id));
}
export default async function Page({ params }: Props) {
  const { locale, id } = await params;
  const record = await loadActionFrame(locale, id);
  if (!record) return <GovernanceActionError status={503} />;
  const labels = await actionFrameLabels(locale);
  return (
    <GovernanceActionFrame
      kind="action"
      title={record.title || labels.action}
      actionTitle={record.title}
      labels={labels}
    />
  );
}
