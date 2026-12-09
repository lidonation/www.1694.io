'use client';

import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { useDelegateTodRep } from '@/hooks/useDelegateToDRep';
import { dRepPhraseProcessor } from '@/lib/utils';
import { Link } from '@/navigation';
import { getDrepMatches, type MatchScore } from '@/services/requests/drepMatch';
import { votingCenterKey } from './useVotingCenter';

export function DrepMatchPanel({
  credential,
  currentId,
  closedAnswers,
}: {
  credential: string;
  currentId: string;
  closedAnswers: number;
}) {
  const t = useTranslations('votingCenter.match');
  const scoreText = useMatchScoreText();
  const heading = useId();
  const { delegate, isDelegating } = useDelegateTodRep();
  const query = useQuery({
    queryKey: votingCenterKey(credential, 'drep-match', currentId),
    queryFn: ({ signal }) => getDrepMatches(credential, signal),
    retry: false,
    gcTime: 0,
  });
  const currentKey = dRepPhraseProcessor(currentId);
  const current = query.data?.find(
    (row) => dRepPhraseProcessor(row.view) === currentKey,
  );

  return (
    <section
      aria-labelledby={heading}
      className="lg:sticky-rail rounded-large border-border-subtle bg-surface-raised grid min-w-0 content-start gap-4 border p-4 wrap-anywhere sm:p-6"
    >
      <h2 id={heading} className="type-title-m">
        {t('title')}
      </h2>
      <p className="text-text-secondary">{t('rule')}</p>
      {/* Keep the list during background refetches; show loading only on first load or retry. */}
      {query.isPending || (query.isError && query.isFetching) ? (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-28" />
        </LoadingPlaceholder>
      ) : query.isError ? (
        <>
          <Alert kind="danger" title={t('error')}>
            {t('retryHelp')}
          </Alert>
          <div>
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t('retry')}
            </Button>
          </div>
        </>
      ) : query.data.length === 0 ? (
        <p role="status">{t('tooFew', { count: closedAnswers })}</p>
      ) : (
        <ol role="list" className="grid gap-3">
          {query.data.map(({ view, given_name, match }) => {
            const name = given_name || view;
            const isCurrent = current?.view === view;
            return (
              <li
                key={view}
                className="rounded-medium bg-surface-sunken flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0">
                  <h3 className="type-title-s">{name}</h3>
                  <p>{scoreText(match)}</p>
                </div>
                {isCurrent ? (
                  <Badge kind="neutral">{t('current')}</Badge>
                ) : (
                  <Button
                    variant="secondary"
                    disabled={!!isDelegating}
                    aria-label={t('redelegateTo', { name })}
                    onClick={() =>
                      void delegate(view, {
                        match: {
                          stakeAddress: credential,
                          currentId,
                          currentScore: current?.match,
                          targetScore: match,
                        },
                      })
                    }
                  >
                    {t('redelegate')}
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <Link
        href="/dreps/list?sort=match&order=desc"
        className="justify-self-start underline"
      >
        {t('compare')}
      </Link>
    </section>
  );
}

export function useMatchScoreText() {
  const t = useTranslations('votingCenter.match');
  const format = useFormatter();
  return (value: MatchScore) =>
    t('score', {
      percent: format.number(value.percentage / 100, { style: 'percent' }),
      matched: value.matchedActions,
      total: value.sharedActions,
    });
}
