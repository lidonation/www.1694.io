import { cache } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import type { ActionFrameLabels } from '@/components/governance/GovernanceActionFrame';
import { getGovernanceAction } from '@/services/requests/governanceActions';
import type { GovernanceActionFrameRecord } from '@/services/requests/governanceActions.contract';
import { canonicalGovernanceActionId } from './governanceActionId';
import { actionBodies, type ActionVotesState } from './governanceActionParams';
import { governanceActionPath } from './governanceActionRoute';
import { publicOrigin } from './publicMetadata';

export const readActionFrame = cache(getGovernanceAction);

/** Canonical path segment for metadata; malformed input stays encoded. */
export function actionPathSegment(id: string): string {
  return `/${canonicalGovernanceActionId(id) ?? encodeURIComponent(id)}`;
}

/**
 * The frame record for an action route: 404 for a malformed or missing ID,
 * a permanent redirect from any alias to the CIP-129 address (keeping
 * `suffix`), and null when the service is unavailable (rendered as 503).
 */
export async function loadActionFrame(
  locale: Locale,
  id: string,
  suffix: '' | '/votes' = '',
): Promise<GovernanceActionFrameRecord | null> {
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) notFound();
  if (canonical !== id)
    permanentRedirect(
      `/${locale}${governanceActionPath}/${canonical}${suffix}`,
    );
  const action = await readActionFrame(canonical);
  if (action.kind === 'not-found') notFound();
  return action.kind === 'ok' ? action.data : null;
}

export async function actionFrameLabels(
  locale: Locale,
): Promise<ActionFrameLabels> {
  const t = await getTranslations({ locale });
  return {
    home: t('shell.home'),
    proposals: t('shell.proposals'),
    onChain: t('shell.onChain'),
    action: t('governanceActionRoutes.actionTitle'),
    votes: t('governanceActionRoutes.votesBreadcrumb'),
  };
}

export function defaultActionBody(
  record: GovernanceActionFrameRecord,
): ActionVotesState['body'] {
  const map = { dreps: 'drep', pools: 'spo', committee: 'committee' } as const;
  return (
    actionBodies.find((body) =>
      record.votes.votingBodies.includes(map[body]),
    ) ?? 'dreps'
  );
}

export function actionFrameMetadata(
  locale: Locale,
  title: string,
  suffix = '',
  query = '',
): Metadata {
  return {
    title,
    robots: { index: false, follow: true },
    alternates: {
      canonical: `${publicOrigin()}/${locale}${governanceActionPath}${suffix}${query ? `?${query}` : ''}`,
    },
  };
}
