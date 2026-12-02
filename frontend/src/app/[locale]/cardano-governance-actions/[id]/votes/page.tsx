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
  defaultActionBody,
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
  const title =
    action.kind === 'ok'
      ? `${t('votesTitle')} · ${action.data.title || t('actionTitle')}`
      : t(action.kind === 'not-found' ? 'notFound' : 'unavailable');
  return actionFrameMetadata(
    locale,
    title,
    `/${canonicalGovernanceActionId(id) ?? encodeURIComponent(id)}/votes`,
    writeActionVotesParams(state, {}, body).toString(),
  );
}
export default async function Page({ params }: Props) {
  const { locale, id } = await params;
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) notFound();
  if (canonical !== id)
    permanentRedirect(`/${locale}${governanceActionPath}/${canonical}/votes`);
  const action = await readActionFrame(canonical);
  if (action.kind === 'not-found') notFound();
  if (action.kind === 'unavailable')
    return <GovernanceActionError status={503} />;
  const labels = await actionFrameLabels(locale);
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  return (
    <GovernanceActionFrame
      kind="votes"
      title={t('votesTitle')}
      actionTitle={action.data.title}
      actionPath={`${governanceActionPath}/${canonical}`}
      labels={labels}
    />
  );
}
