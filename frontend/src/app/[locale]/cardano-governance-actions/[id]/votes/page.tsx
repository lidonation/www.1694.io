import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import { GovernanceActionError } from '@/components/governance/GovernanceActionError';
import {
  actionFrameLabels,
  actionFrameMetadata,
  actionPathSegment,
  defaultActionBody,
  loadActionFrame,
  readActionFrame,
} from '@/lib/governanceActionPage';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import {
  parseActionVotesParams,
  writeActionVotesParams,
  type ActionSearchParams,
} from '@/lib/governanceActionParams';

type Props = {
  params: Promise<{ locale: Locale; id: string }>;
  searchParams: Promise<ActionSearchParams>;
};
export async function generateMetadata({ params, searchParams }: Props) {
  const { locale, id } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  const action = await readActionFrame(id);
  const body = action.kind === 'ok' ? defaultActionBody(action.data) : 'dreps';
  const { state } = parseActionVotesParams(await searchParams, body);
  let title = t(action.kind === 'not-found' ? 'notFound' : 'unavailable');
  if (action.kind === 'ok')
    title = `${t('votesTitle')} · ${action.data.title || t('actionTitle')}`;
  return actionFrameMetadata(
    locale,
    title,
    `${actionPathSegment(id)}/votes`,
    writeActionVotesParams(state, {}, body).toString(),
  );
}
export default async function Page({ params }: Props) {
  const { locale, id } = await params;
  const record = await loadActionFrame(locale, id, '/votes');
  if (!record) return <GovernanceActionError status={503} />;
  const labels = await actionFrameLabels(locale);
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  return (
    <GovernanceActionFrame
      kind="votes"
      title={t('votesTitle')}
      actionTitle={record.title}
      actionPath={`${governanceActionPath}/${record.id}`}
      labels={labels}
    />
  );
}
