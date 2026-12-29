'use client';
import { useTranslations } from 'next-intl';
import type { DelegationResultProps } from '../../../types/transactionOutcome';
import { TransactionReviewDialog } from './TransactionReviewDialog';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

export function DelegationResult({
  outcome,
  currentName,
  onClose,
  onRetry,
}: DelegationResultProps) {
  const t = useTranslations('delegationResult');
  const tx = useTranslations('transactionResult');
  return (
    <TransactionReviewDialog
      title={t(`${outcome.status}Title`)}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onRetry}>{t('tryAgain')}</Button>
          <Button variant="secondary" onClick={onClose}>
            {tx('close')}
          </Button>
        </>
      }
    >
      {outcome.status === 'declined' && (
        <Alert kind="warning" title={t('declinedAlert')}>
          {currentName
            ? t('declinedBody', { name: currentName })
            : t('declinedNoCurrent')}
        </Alert>
      )}
      {outcome.status !== 'declined' && (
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
          <div className="gap-space-2 flex flex-col">
            <p className="type-caption text-text-secondary">{tx('reason')}</p>
            <p className="wrap-anywhere">
              {outcome.reason === 'transactionInProgress'
                ? tx('transactionInProgress')
                : outcome.reason || tx('unknownReason')}
            </p>
          </div>
        </>
      )}
    </TransactionReviewDialog>
  );
}
