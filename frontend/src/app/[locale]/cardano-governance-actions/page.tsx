import { Suspense, use } from 'react';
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

function ListSource({ read }: { read: ReturnType<typeof readActionList> }) {
  const result = use(read);
  if (result.kind !== 'ok') return null;
  return (
    <ActionSource
      network={CONFIGURED_NETWORK}
      freshness={result.data.stale === true ? null : result.data}
    />
  );
}

export default async function Page({ params, searchParams }: Props) {
  const [{ locale }, input] = await Promise.all([params, searchParams]);
  const { state, dropped } = parseActionListParams(input);
  // Same key as generateMetadata, so the request-scoped cache reads once.
  const read = readActionList(actionListCanonical(state).query);
  const [t, labels] = await Promise.all([
    getTranslations({ locale, namespace: 'governanceActionRoutes' }),
    actionFrameLabels(locale),
  ]);
  return (
    <>
      <GovernanceActionFrame
        kind="list"
        title={t('listTitle')}
        labels={labels}
        aside={
          <Suspense fallback={null}>
            <ListSource read={read} />
          </Suspense>
        }
      />
      <OnChainActionList
        state={state}
        result={read}
        dropped={actionListDroppedValues(input, dropped)}
      />
    </>
  );
}
