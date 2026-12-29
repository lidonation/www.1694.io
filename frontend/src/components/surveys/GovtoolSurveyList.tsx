'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ActionListLoading } from '@/components/governance/ActionListLoading';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { StatePanel } from '@/components/ui/StatePanel';
import { Link } from '@/navigation';
import { proposalPath } from '@/lib/proposalDetail';
import {
  type SurveyListState,
  writeSurveyListParams,
} from '@/lib/surveyListParams';
import { getGovtoolSurveys } from '@/services/requests/surveys';
import type { GovtoolSurveyRow } from '@/services/requests/surveys.contract';

export function GovtoolSurveyRows({ rows }: { rows: GovtoolSurveyRow[] }) {
  const t = useTranslations('surveyList');
  const poll = useTranslations('pollResponse');
  return (
    <ul className="gap-space-3 grid md:grid-cols-2">
      {rows.map((row) => {
        const title =
          row.title || t('govtool.proposal', { id: row.proposalId });
        const action = t(
          row.status === 'open' ? 'govtool.answer' : 'govtool.view',
        );
        const href = `${proposalPath(row.routeId ?? row.proposalId)}#poll-response-title`;
        return (
          <li
            key={row.pollId}
            className="bg-surface-raised border-border-subtle rounded-medium p-space-4 gap-space-2 flex min-w-0 flex-col items-start border"
          >
            <h3
              className="type-body-strong wrap-anywhere"
              translate={row.title ? 'no' : undefined}
            >
              {title}
            </h3>
            <div className="gap-space-2 flex flex-wrap items-center">
              <Badge kind="info" mark="square">
                {t('sourceBadge.govtool')}
              </Badge>
              <Badge kind={row.status === 'open' ? 'success' : 'neutral'}>
                {t(`statusOption.${row.status}`)}
              </Badge>
              <span className="type-caption text-text-secondary">
                {t('roleOption.drep')}
              </span>
            </div>
            <p className="type-body-small">{poll('question')}</p>
            <ul className="type-body-small text-text-secondary ps-space-5 list-disc">
              <li>{poll('yes')}</li>
              <li>{poll('no')}</li>
            </ul>
            <p className="type-caption text-text-secondary">
              {t('govtool.responses', { count: row.responses })}
            </p>
            <Link
              href={href}
              prefetch={false}
              className="text-action-primary type-body-strong underline"
              aria-label={`${action}: ${title}`}
            >
              {action}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function useGovtoolSurveyList(state: SurveyListState) {
  return useInfiniteQuery({
    enabled: state.source !== 'voting-center' && !state.linked && !state.mine,
    queryKey: [
      'surveys',
      'govtool',
      writeSurveyListParams({ ...state, source: undefined }).toString(),
    ],
    queryFn: async ({ pageParam, signal }) => {
      const read = await getGovtoolSurveys(state, {
        after: pageParam ?? undefined,
        signal,
      });
      if (read.kind === 'unavailable')
        throw new Error('GovTool surveys unavailable');
      return read.data;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function GovtoolSurveyList({
  selected,
  list,
}: {
  selected: boolean;
  list: ReturnType<typeof useGovtoolSurveyList>;
}) {
  const t = useTranslations('surveyList');
  const rows = [
    ...new Map(
      list.data?.pages.flatMap(({ data }) =>
        data.map((row) => [row.pollId, row] as const),
      ),
    ).values(),
  ];
  if (!selected && !rows.length && !list.isError) return null;

  return (
    <section
      aria-label={t('govtool.heading')}
      className="gap-space-3 flex flex-col"
    >
      <h2 className="type-title-sm">{t('govtool.heading')}</h2>
      {list.isPending ? <ActionListLoading label={t('loading')} /> : null}
      {list.isError && !list.isFetchNextPageError ? (
        <div role="alert">
          <StatePanel
            headingLevel={3}
            title={t('govtool.unavailable')}
            actions={[
              {
                children: t('retry'),
                variant: 'secondary',
                onClick: () => void list.refetch(),
                disabled: list.isFetching,
              },
            ]}
          >
            {t('govtool.failureHelp')}
          </StatePanel>
        </div>
      ) : null}
      {list.isSuccess && !rows.length ? <p>{t('govtool.empty')}</p> : null}
      {rows.length ? <GovtoolSurveyRows rows={rows} /> : null}
      {list.isFetchNextPageError ? <p role="alert">{t('moreFailed')}</p> : null}
      {list.hasNextPage ? (
        <div>
          <Button
            variant="secondary"
            onClick={() => void list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
          >
            {t(list.isFetchingNextPage ? 'loadingMore' : 'govtool.more')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
