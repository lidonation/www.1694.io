import { cache } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import type { ActionFrameLabels } from '@/components/governance/GovernanceActionFrame';
import { getGovernanceAction } from '@/services/requests/governanceActions';
import type { GovernanceActionFrameRecord } from '@/services/requests/governanceActions.contract';
import { actionBodies, type ActionVotesState } from './governanceActionParams';
import { governanceActionPath } from './governanceActionRoute';
import { publicOrigin } from './publicMetadata';

export const readActionFrame = cache(getGovernanceAction);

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
