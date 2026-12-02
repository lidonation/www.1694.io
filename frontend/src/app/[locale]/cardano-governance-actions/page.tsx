import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { OnChainActionList } from '@/components/governance/OnChainActionList';
import { readActionList } from '@/lib/onChainActionPage';
import { actionListCanonical } from '@/lib/onChainActionList';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import { actionFrameLabels } from '@/lib/governanceActionPage';
import {
  parseActionListParams,
  writeActionListParams,
  type ActionSearchParams,
} from '@/lib/governanceActionParams';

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
  const { state } = parseActionListParams(await searchParams);
  const variant = actionListCanonical(state);
  const result = await readActionList(variant.query);
  return {
    title: t('listTitle'),
    ...publicRouteMetadata(locale, '/cardano-governance-actions', {
      ...variant,
      indexable:
        variant.indexable &&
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
  const { state } = parseActionListParams(await searchParams);
  const result = await readActionList(writeActionListParams(state).toString());
  return (
    <>
      <GovernanceActionFrame
        kind="list"
        title={t('listTitle')}
        labels={await actionFrameLabels(locale)}
      />
      <OnChainActionList
        state={state}
        result={result}
        network={
          process.env.NEXT_PUBLIC_NETWORK_ID === '0' ? 'preview' : 'mainnet'
        }
      />
    </>
  );
}
