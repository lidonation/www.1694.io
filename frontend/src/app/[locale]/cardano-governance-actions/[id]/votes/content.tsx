import { redirect } from 'next/navigation';
import { Link } from '@/navigation';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { ActionVotesPage } from '@/components/governance/ActionVotesPage';
import { loadActionVotesPage } from '@/lib/actionVotesPage';
import { readActionDetail } from '@/lib/governanceActionDetailPage';
import { getTranslations } from 'next-intl/server';
import english from '../../../../../../messages/governance-action-votes.en.json';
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
  const metadata = actionFrameMetadata(
    locale,
    title,
    `${actionPathSegment(id)}/votes`,
    writeActionVotesParams(state, {}, body).toString(),
  );
  metadata.robots = {
    index:
      action.kind === 'ok' &&
      !state.q &&
      !state.vote &&
      state.sort === 'power' &&
      state.body === body,
    follow: true,
  };
  return metadata;
}
export default async function Page({ params, searchParams }: Props) {
  const { locale, id } = await params;
  const record = await loadActionFrame(locale, id, '/votes');
  if (!record) return <GovernanceActionError status={503} />;
  const [labels, loaded, detail] = await Promise.all([
    actionFrameLabels(locale),
    loadActionVotesPage(record, await searchParams),
    readActionDetail(record.id),
  ]);
  const requested = parseActionVotesParams(
    await searchParams,
    loaded.bodies[0] ?? 'dreps',
  ).state;
  if (requested.page !== loaded.state.page) {
    const query = writeActionVotesParams(
      loaded.state,
      {},
      loaded.bodies[0] ?? 'dreps',
    ).toString();
    redirect(
      `/${locale}${governanceActionPath}/${record.id}/votes${query ? `?${query}` : ''}`,
    );
  }
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  return (
    <div className="[&_[data-action-frame]]:pb-space-3">
      <GovernanceActionFrame
        kind="votes"
        title={t('votesTitle')}
        actionTitle={record.title}
        actionPath={`${governanceActionPath}/${record.id}`}
        labels={labels}
      />
      <p className="type-body text-text-secondary mb-space-6">
        {english.action}
        {' · '}
        <Link
          className="text-action-primary underline underline-offset-4"
          href={`${governanceActionPath}/${record.id}`}
          prefetch={false}
        >
          <span lang="und" translate="no">
            {record.title || t('actionTitle')}
          </span>
        </Link>
      </p>
      <ActionVotesPage
        actionId={record.id}
        {...loaded}
        freshness={
          detail.kind === 'ok'
            ? {
                updatedAt: detail.data.updatedAt ?? null,
                epoch: detail.data.epoch ?? null,
                stale: detail.data.stale ?? null,
              }
            : undefined
        }
        network={CONFIGURED_NETWORK}
      />
    </div>
  );
}
