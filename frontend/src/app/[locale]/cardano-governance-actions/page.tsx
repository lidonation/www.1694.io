import { Suspense, use } from 'react';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { listGraph } from '@/lib/webpageStructuredData';
import { actionTrail, type ActionFrameLabels } from '@/lib/pageTrails';
import { OnChainActionList } from '@/components/governance/OnChainActionList';
import { readActionList } from '@/lib/onChainActionPage';
import { actionListCanonical } from '@/lib/onChainActionList';
import { governanceActionPath } from '@/lib/governanceActionRoute';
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

type ListInput = ReturnType<typeof parseActionListParams>;

/** The address of the list variant, and whether it may be indexed. */
async function listVariant(locale: Locale, { state, dropped }: ListInput) {
  const variant = actionListCanonical(state);
  const result = await readActionList(variant.query);
  return {
    ...variant,
    indexable:
      variant.indexable &&
      dropped.length === 0 &&
      locale === 'en' &&
      result.kind === 'ok' &&
      result.data.data.length > 0 &&
      state.page <= result.data.totalPages,
  };
}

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
  const input = parseActionListParams(await searchParams);
  return {
    title: t('listTitle'),
    ...publicRouteMetadata(
      locale,
      '/cardano-governance-actions',
      await listVariant(locale, input),
    ),
  };
}

async function ListJsonLd({
  locale,
  input,
  title,
  labels,
}: {
  locale: Locale;
  input: ListInput;
  title: string;
  labels: ActionFrameLabels;
}) {
  // Same key as listVariant, so the request-scoped cache reads once.
  const result = await readActionList(actionListCanonical(input.state).query);
  return (
    <WebpageJsonLd
      data={listGraph({
        locale,
        path: '/cardano-governance-actions',
        ...(await listVariant(locale, input)),
        name: title,
        inLanguage: locale,
        items:
          result.kind === 'ok'
            ? result.data.data.map(({ id, title }) => ({
                name: title,
                path: `${governanceActionPath}/${encodeURIComponent(id)}` as const,
              }))
            : null,
        trail: actionTrail({ kind: 'list', labels }),
      })}
    />
  );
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
      <Suspense fallback={null}>
        <ListJsonLd
          locale={locale}
          input={{ state, dropped }}
          title={t('listTitle')}
          labels={labels}
        />
      </Suspense>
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
