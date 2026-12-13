'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { CONFIGURED_NETWORK } from '@/constants';
import { checkVotingFees } from '@/lib/cardano/votingCenterFees';
import {
  readBatchReceipt,
  refreshBatchReceipt,
  type BatchProgress,
} from '@/lib/votingCenterBatchReceipt';
import { transactionExplorerUrl } from '@/lib/external/urls';

export const batchProgressKey = (credential: string) =>
  ['drep-batch-progress', CONFIGURED_NETWORK, credential] as const;

export function useBatchProgress(credential: string) {
  const live = useQuery<BatchProgress | null>({
    queryKey: batchProgressKey(credential),
    queryFn: () => null,
    enabled: false,
  }).data;
  // The signing task owns active groups. Once it stops after a timeout,
  // the receipt reader can keep checking without replacing in-flight progress.
  const recover =
    !live ||
    (live.groups.some(({ outcome }) => outcome === 'timedOut') &&
      live.groups.every(
        ({ outcome }) =>
          !['ready', 'signed', 'held', 'pending'].includes(outcome),
      ));
  const recovered = useQuery({
    queryKey: [
      ...batchProgressKey(credential),
      'recovered',
      live?.groups ?? null,
    ],
    enabled: recover,
    queryFn: async () => {
      const receipt = readBatchReceipt(CONFIGURED_NETWORK, credential);
      return receipt && refreshBatchReceipt(receipt, checkVotingFees);
    },
    refetchInterval: (query) =>
      query.state.data?.groups.some(
        ({ outcome }) => outcome === 'pending' || outcome === 'timedOut',
      )
        ? 5000
        : false,
  }).data;
  return recover ? (recovered ?? live) : live;
}

export function BatchTransactions({ progress }: { progress: BatchProgress }) {
  const t = useTranslations('votingCenter.batch');
  const total = progress.groups.length;
  const confirmed = progress.groups.filter(
    ({ outcome }) => outcome === 'confirmed',
  ).length;
  return (
    <section aria-label={t('tracker.title')} className="min-w-0 space-y-3">
      <h2 className="type-title-md">{t('tracker.title')}</h2>
      <p role="status" className="type-caption text-text-secondary">
        {t('tracker.witnesses', { count: progress.witnesses, total })}
        {' · '}
        {t('tracker.confirmed', { count: confirmed, total })}
      </p>
      <ul className="divide-border-subtle divide-y">
        {progress.groups.map(({ hash, count, outcome, block }, index) => (
          <li key={hash} className="min-w-0 space-y-1 py-3 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <strong className="type-label">
                {t('transaction', { index: index + 1 })}
              </strong>
              <span className="type-caption text-text-secondary">
                {t('tracker.votes', { count })}
              </span>
            </div>
            <p
              className={
                outcome === 'confirmed'
                  ? 'text-status-success flex items-center gap-1.5'
                  : 'text-text-secondary'
              }
            >
              {outcome === 'confirmed' && <Icon name="check" size={16} />}
              {t(`outcome.${outcome}`)}
            </p>
            {outcome === 'confirmed' && (
              <dl className="type-caption text-text-secondary space-y-1 pt-1">
                <div>
                  <dt>{t('tracker.id')}</dt>
                  <dd className="font-mono wrap-anywhere">{hash}</dd>
                </div>
                {block && (
                  <div>
                    <dt>
                      {block.height === undefined
                        ? t('tracker.block')
                        : t('tracker.blockHeight', { height: block.height })}
                    </dt>
                    <dd className="font-mono wrap-anywhere">{block.hash}</dd>
                  </div>
                )}
                <div>
                  <dt className="sr-only">{t('tracker.explorer')}</dt>
                  <dd>
                    <a
                      className="text-action-primary inline-flex min-h-11 items-center underline underline-offset-2"
                      href={transactionExplorerUrl(hash)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('tracker.open')}
                    </a>
                  </dd>
                </div>
              </dl>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
