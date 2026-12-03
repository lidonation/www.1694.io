import { Suspense } from 'react';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { GovernanceActionDetail } from '@/components/governance/GovernanceActionDetail';
import {
  readActionDetail,
  loadActionDetail,
} from '@/lib/governanceActionDetailPage';
import { metaDescription, publicOrigin } from '@/lib/publicMetadata';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { GovernanceActionError } from '@/components/governance/GovernanceActionError';
import { DeferredWhoVotedCard } from '@/components/governance/WhoVotedCard';
import {
  actionFrameLabels,
  actionFrameMetadata,
  actionPathSegment,
  loadWhoVoted,
} from '@/lib/governanceActionPage';

type Props = { params: Promise<{ locale: Locale; id: string }> };
export async function generateMetadata({ params }: Props) {
  const { locale, id } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  const action = await readActionDetail(id);
  let title = t(action.kind === 'not-found' ? 'notFound' : 'unavailable');
  if (action.kind === 'ok') {
    title = action.data.title || t('actionTitle');
    if (action.data.anchor.state === 'unreachable') {
      const reference = await getTranslations({
        locale,
        namespace: 'governanceReference',
      });
      title = reference('titleUnavailable');
    }
  }
  const metadata = actionFrameMetadata(locale, title, actionPathSegment(id));
  if (action.kind === 'ok' && action.data.anchor.state === 'match') {
    const description = metaDescription(action.data.anchor.abstract);
    if (description) metadata.description = description;
  }

  return metadata;
}
export default async function Page({ params }: Props) {
  const { locale, id } = await params;
  const record = await loadActionDetail(locale, id);
  if (!record) return <GovernanceActionError status={503} />;
  // Not awaited: the card streams in, so the votes reads never delay the page.
  const voters = loadWhoVoted(record);
  const labels = await actionFrameLabels(locale);
  return (
    <GovernanceActionDetail
      record={record}
      network={CONFIGURED_NETWORK}
      labels={labels}
      copyUrl={`${publicOrigin()}/${locale}${governanceActionPath}/${record.id}`}
      whoVoted={
        <Suspense>
          <DeferredWhoVotedCard actionId={record.id} read={voters} />
        </Suspense>
      }
    />
  );
}
