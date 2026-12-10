import { redirect } from 'next/navigation';
import { Link } from '@/navigation';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { ActionVotesPage } from '@/components/governance/ActionVotesPage';
import { loadActionVotesPage } from '@/lib/actionVotesPage';
import { readActionDetail } from '@/lib/governanceActionDetailPage';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import { GovernanceActionError } from '@/components/governance/GovernanceActionError';
import { ActionSource } from '@/components/governance/ActionSource';
import {
  actionFrameLabels,
  actionFrameMetadata,
  actionPathSegment,
  defaultActionBody,
  loadActionFrame,
  readActionFrame,
} from '@/lib/governanceActionPage';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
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
  const states = await getTranslations({
    locale,
    namespace: 'governanceActionStates',
  });
  const action = await readActionFrame(id);
  const body = action.kind === 'ok' ? defaultActionBody(action.data) : 'dreps';
  const { state } = parseActionVotesParams(await searchParams, body);
  let title = states(action.kind === 'not-found' ? 'notFound' : 'unavailable');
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
  // Freshness comes from the detail read; start it with the frame read so the
  // two upstream requests overlap. An alias redirects, so it is not read.
  const freshnessRead =
    canonicalGovernanceActionId(id) === id ? readActionDetail(id) : undefined;
  const record = await loadActionFrame(locale, id, '/votes');
  if (!record) return <GovernanceActionError status={503} />;
  const query = await searchParams;
  const [labels, loaded, detail] = await Promise.all([
    actionFrameLabels(locale),
    loadActionVotesPage(record, query),
    freshnessRead,
  ]);
  const defaultBody = defaultActionBody(record);
  const requested = parseActionVotesParams(query, defaultBody).state;
  if (requested.page !== loaded.state.page) {
    const target = writeActionVotesParams(
      loaded.state,
      {},
      defaultBody,
    ).toString();
    redirect(
      `/${locale}${governanceActionPath}/${record.id}/votes${target ? `?${target}` : ''}`,
    );
  }
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  const freshness = detail?.kind === 'ok' ? detail.data : null;
  const read = loaded.result.kind === 'ok' && freshness;
  return (
    <div className="[&_[data-action-frame]]:pb-space-3">
      <GovernanceActionFrame
        kind="votes"
        title={t('votesTitle')}
        actionTitle={record.title}
        actionPath={`${governanceActionPath}/${record.id}`}
        labels={labels}
        aside={
          read && (
            <ActionSource
              network={CONFIGURED_NETWORK}
              freshness={freshness}
              stale={freshness.stale === true}
            />
          )
        }
      />
      <p className="type-body text-text-secondary mb-space-6">
        {t('actionTitle')}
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
        stale={freshness?.stale === true}
      />
    </div>
  );
}
