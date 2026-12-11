import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { OnChainActionList } from '@/components/governance/OnChainActionList';
import { readActionList } from '@/lib/onChainActionPage';
import { actionListCanonical } from '@/lib/onChainActionList';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import { ActionSource } from '@/components/governance/ActionSource';
import { actionFrameLabels } from '@/lib/governanceActionPage';
import {
  parseActionListParams,
  type ActionSearchParams,
} from '@/lib/governanceActionParams';
import { actionListDroppedValues } from '@/lib/actionListDroppedValues';
import { CONFIGURED_NETWORK } from '@/constants/urls';

type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<ActionSearchParams>;
};
export async function generateMetadata({ params, searchParams }: Props) {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  const input = await searchParams;
  const { state, dropped } = parseActionListParams(input);
  const variant = actionListCanonical(state);
  const result = await readActionList(variant.query);
  return {
    title: t('listTitle'),
    ...publicRouteMetadata(locale, '/cardano-governance-actions', {
      ...variant,
      indexable:
        variant.indexable &&
        dropped.length === 0 &&
        locale === 'en' &&
        result.kind === 'ok' &&
        result.data.data.length > 0 &&
        state.page <= result.data.totalPages,
    }),
  };
}
export default async function Page({ params, searchParams }: Props) {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: 'governanceActionRoutes',
  });
  const input = await searchParams;
  const { state, dropped } = parseActionListParams(input);
  const states = await getTranslations({
    locale,
    namespace: 'governanceActionList',
  });
  // Same key as generateMetadata, so the request-scoped cache reads once.
  const result = await readActionList(actionListCanonical(state).query);
  return (
    <>
      <GovernanceActionFrame
        kind="list"
        title={result.kind === 'ok' ? t('listTitle') : states('unavailable')}
        labels={await actionFrameLabels(locale)}
        aside={
          result.kind === 'ok' && (
            <ActionSource
              network={CONFIGURED_NETWORK}
              freshness={result.data.stale === true ? null : result.data}
            />
          )
        }
      />
      <OnChainActionList
        state={state}
        result={result}
        dropped={actionListDroppedValues(input, dropped)}
      />
    </>
  );
}
