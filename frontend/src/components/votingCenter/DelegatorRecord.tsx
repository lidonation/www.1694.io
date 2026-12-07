'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { getRecordReplies } from '@/services/requests/votingCenterReplies';
import { useGovernanceSession, votingCenterKey } from './useVotingCenter';

export function DelegatorRecord() {
  const t = useTranslations('votingCenter.reply');
  const session = useGovernanceSession();
  const delegator = session.data?.role === 'delegator' ? session.data : null;
  return (
    <div className="base_container py-space-6 flex min-w-0 flex-col items-start gap-4">
      <Link href="/voting-center">{t('back')}</Link>
      <h1 className="type-title-xl">{t('record')}</h1>
      {session.isPending && <p role="status">{t('loading')}</p>}
      {session.isError && (
        <>
          <p role="alert">{t('loadError')}</p>
          <Button variant="secondary" onClick={() => void session.refetch()}>
            {t('retry')}
          </Button>
        </>
      )}
      {session.isSuccess && !delegator && <p>{t('delegatorsOnly')}</p>}
      {session.isSuccess && delegator && (
        <Replies
          key={`${delegator.credential}:${delegator.delegatedTo ?? ''}`}
          credential={delegator.credential}
        />
      )}
    </div>
  );
}

function Replies({ credential }: { credential: string }) {
  const t = useTranslations('votingCenter.reply');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: votingCenterKey(credential, 'record-replies', page),
    queryFn: ({ signal }) => getRecordReplies(credential, page, signal),
    retry: false,
    gcTime: 0,
  });
  return (
    <section className="flex w-full max-w-3xl min-w-0 flex-col items-start gap-4">
      <h2 className="type-title-md">{t('recordReplies')}</h2>
      {query.isFetching && <p role="status">{t('loading')}</p>}
      {query.isError && !query.isFetching && (
        <>
          <Alert kind="danger" title={t('loadError')}>
            {t('tryAgain')}
          </Alert>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        </>
      )}
      {query.isSuccess && !query.isFetching && (
        <>
          {!query.data.replies.length && <p>{t('emptyRecord')}</p>}
          {query.data.replies.length > 0 && (
            <ul className="grid w-full gap-3">
              {query.data.replies.map((reply) => {
                const id = canonicalGovernanceActionId(reply.action);
                return (
                  <li
                    key={reply.id}
                    className="border-border-subtle bg-surface-raised rounded-large flex min-w-0 flex-col gap-3 border p-4 wrap-anywhere"
                  >
                    <h3 className="type-title-sm">
                      {id ? (
                        <Link href={`${governanceActionPath}/${id}`}>
                          {reply.title ?? id}
                        </Link>
                      ) : (
                        (reply.title ?? reply.action)
                      )}
                    </h3>
                    <p className="type-body-small whitespace-pre-wrap">
                      {reply.text}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {(page > 1 || query.data.hasMore) && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                {t('previous')}
              </Button>
              <Button
                variant="secondary"
                disabled={!query.data.hasMore}
                onClick={() => setPage(page + 1)}
              >
                {t('next')}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
