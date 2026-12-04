import { Suspense } from 'react';
import { DeferredWhoVotedCard } from '@/components/governance/WhoVotedCard';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { getTranslations } from 'next-intl/server';
import { permanentRedirect } from 'next/navigation';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import type { Locale } from '@/constants/locales';
import { GovernanceActionPageRead } from '@/components/governance/GovernanceActionPageRead';
import { readActionDetail } from '@/lib/governanceActionDetailPage';
import { metaDescription, publicOrigin } from '@/lib/publicMetadata';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { GovernanceActionError } from '@/components/governance/GovernanceActionError';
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
  const states = await getTranslations({
    locale,
    namespace: 'governanceActionStates',
  });
  const action = await readActionDetail(id);
  let title = states(action.kind === 'not-found' ? 'notFound' : 'unavailable');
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
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) return <GovernanceActionError status={404} id={id} />;
  if (canonical !== id)
    permanentRedirect(`/${locale}${governanceActionPath}/${canonical}`);
  const result = await readActionDetail(canonical);
  const labels = await actionFrameLabels(locale);
  return (
    <GovernanceActionPageRead
      key={canonical}
      id={id}
      result={result}
      whoVoted={
        result.kind === 'ok' ? (
          <Suspense>
            <DeferredWhoVotedCard
              actionId={canonical}
              read={loadWhoVoted(result.data)}
            />
          </Suspense>
        ) : undefined
      }
      network={CONFIGURED_NETWORK}
      labels={labels}
      copyUrl={`${publicOrigin()}/${locale}${governanceActionPath}/${canonical}`}
    />
  );
}
