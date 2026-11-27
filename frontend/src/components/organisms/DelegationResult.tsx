'use client';
import { useTranslations } from 'next-intl';
import { CONFIGURED_NETWORK } from '@/constants';
import type { DelegationResultProps } from '../../../types/transactionOutcome';
import { TransactionReviewDialog } from './TransactionReviewDialog';
import { TransactionProgress } from '../molecules/TransactionProgress';
import { TransactionReference } from '../molecules/TransactionReference';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

export function DelegationResult({
  outcome,
  targetId,
  targetName,
  currentName,
  onClose,
  onRetry,
  onCheckAgain,
}: DelegationResultProps) {
  const t = useTranslations('delegationResult');
  const tx = useTranslations('transactionResult');
  const feedback = useTranslations('feedback');
  const title =
    outcome.status === 'confirmed'
      ? t('confirmedTitle', { name: targetName })
      : t(`${outcome.status}Title`);
  const canRetry =
    outcome.status === 'declined' ||
    outcome.status === 'rejected' ||
    outcome.status === 'failed';
  return (
    <TransactionReviewDialog
      title={title}
      onClose={onClose}
      actions={
        <>
          {canRetry && <Button onClick={onRetry}>{t('tryAgain')}</Button>}
          {outcome.status === 'timedOut' && (
            <Button onClick={onCheckAgain}>{tx('checkAgain')}</Button>
          )}
          {outcome.status === 'confirmed' && (
            <Button
              href={`/dreps/${encodeURIComponent(targetId)}/timeline`}
              onClick={onClose}
            >
              {t('timeline')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {tx('close')}
          </Button>
        </>
      }
    >
      {outcome.status === 'submitted' && (
        <>
          <TransactionProgress />
          <p role="status">{tx('submittedBody')}</p>
        </>
      )}
      {outcome.status === 'declined' && (
        <Alert kind="warning" title={t('declinedAlert')}>
          {currentName
            ? t('declinedBody', { name: currentName })
            : t('declinedNoCurrent')}
        </Alert>
      )}
      {outcome.status === 'confirmed' && (
        <Alert
          kind="success"
          title={t('confirmedAlert', {
            network: feedback(CONFIGURED_NETWORK),
          })}
        >
          {t('confirmedBody')}
        </Alert>
      )}
      {(outcome.status === 'failed' || outcome.status === 'rejected') && (
        <>
          <Alert
            kind="danger"
            title={t(
              outcome.status === 'rejected' ? 'rejectedAlert' : 'failedAlert',
            )}
          >
            {currentName
              ? t('failedBody', { name: currentName })
              : t('failedNoCurrent')}
          </Alert>
          <div className="flex flex-col gap-2">
            <p className="type-caption text-text-secondary">{tx('reason')}</p>
            <p className="wrap-anywhere">
              {outcome.reason === 'transactionInProgress'
                ? tx('transactionInProgress')
                : outcome.reason || tx('unknownReason')}
            </p>
          </div>
        </>
      )}
      {outcome.status === 'timedOut' && (
        <Alert kind="warning" title={tx('timedOutAlert')}>
          {tx('timedOutBody')}
        </Alert>
      )}
      {'hash' in outcome && outcome.status !== 'confirmed' && (
        <TransactionReference hash={outcome.hash} />
      )}
    </TransactionReviewDialog>
  );
}
