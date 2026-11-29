'use client';
import { useTranslations } from 'next-intl';
import { ExplorerLink } from '../ui/ExternalLink';

export function TransactionReference({ hash }: { hash: string }) {
  const t = useTranslations('transactionResult');
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <p className="type-caption text-text-secondary">{t('transaction')}</p>
      <p className="font-mono wrap-anywhere">{hash}</p>
      <ExplorerLink kind="transaction" id={hash} label={t('viewTransaction')} />
    </div>
  );
}
