import { OfflineCopy, OfflineGone } from '@/components/offline/OfflineCopy';
import { Suspense } from 'react';
import { DeferredWhoVotedCard } from '@/components/governance/WhoVotedCard';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { getTranslations } from 'next-intl/server';
import { permanentRedirect } from 'next/navigation';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import type { Locale } from '@/constants/locales';
import { GovernanceActionPageRead } from '@/components/governance/GovernanceActionPageRead';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { governanceActionPageGraph } from '@/lib/governanceActionStructuredData';
import { referenceStatusLabel } from '@/lib/governanceReference';
import { readActionDetail } from '@/lib/governanceActionDetailPage';
import {
  metaDescription,
  publicOgMetadata,
  publicOrigin,
} from '@/lib/publicMetadata';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { actionTrail } from '@/lib/pageTrails';
import { shownActionTitle } from '@/lib/governanceActionTitle';
import type { ActionRead } from '@/services/requests/governanceActions.contract';
import { getOgImageHash } from '@/services/requests/ogImages';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { GovernanceActionError } from '@/components/governance/GovernanceActionError';
import {
  actionFrameLabels,
  actionFrameMetadata,
  actionPathSegment,
  loadWhoVoted,
} from '@/lib/governanceActionPage';

// A found action is public content; English is the listed language.
const isIndexed = (locale: Locale, kind: ActionRead<unknown>['kind']) =>
  kind === 'ok' && locale === 'en';

type Props = { params: Promise<{ locale: Locale; id: string }> };
type ActionDetailRead = Awaited<ReturnType<typeof readActionDetail>>;

// The words the page shows in its type and status badges.
async function badgeLabels(locale: Locale, action: ActionDetailRead) {
  if (action.kind !== 'ok') return { type: null, status: null };
  const t = await getTranslations({ locale, namespace: 'governanceReference' });
  const { type, status } = action.data;
  return {
    type: type ? t(`type.${actionTypeKeys[type]}`) : null,
    status: t(referenceStatusLabel(status)),
  };
}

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
  const canonical = canonicalGovernanceActionId(id);
  // Read beside the record, so the page waits for the slower of the two only.
  const [action, hash] = await Promise.all([
    readActionDetail(id),
    canonical ? getOgImageHash('governance-action', canonical, locale) : null,
  ]);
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
  if (isIndexed(locale, action.kind))
    metadata.robots = { index: true, follow: true };
  if (action.kind === 'ok' && action.data.anchor.state === 'match') {
    const description = metaDescription(action.data.anchor.abstract);
    if (description) metadata.description = description;
  }
  // The action's rendered card (#794) once one is stored; else the branded one.
  if (action.kind === 'ok' && canonical)
    Object.assign(
      metadata,
      publicOgMetadata({
        locale,
        title,
        description: metadata.description ?? undefined,
        url: String(metadata.alternates?.canonical),
        type: 'article',
        image: { type: 'governance-action', id: canonical, hash, alt: title },
      }),
    );

  return metadata;
}
export default async function Page({ params }: Props) {
  const { locale, id } = await params;
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) return <GovernanceActionError status={404} id={id} />;
  if (canonical !== id)
    permanentRedirect(`/${locale}${governanceActionPath}/${canonical}`);
  const result = await readActionDetail(canonical);
  const [labels, badges] = await Promise.all([
    actionFrameLabels(locale),
    badgeLabels(locale, result),
  ]);
  const actionTitle =
    result.kind === 'ok' ? shownActionTitle(result.data) : null;
  return (
    <>
      <WebpageJsonLd
        data={governanceActionPageGraph({
          locale,
          indexable: isIndexed(locale, result.kind),
          result,
          labels: badges,
          trail: actionTrail({ kind: 'action', labels, actionTitle }),
        })}
      />
      {result.kind === 'ok' && (
        <OfflineCopy
          final={
            result.data.stale !== true &&
            ['enacted', 'expired', 'dropped'].includes(result.data.status)
          }
          deadline={
            result.data.status === 'voting'
              ? result.data.lifecycle.votingDeadline?.date
              : undefined
          }
          stale={result.data.stale === true}
        />
      )}
      {result.kind === 'not-found' && <OfflineGone />}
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
    </>
  );
}
