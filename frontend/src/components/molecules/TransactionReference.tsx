import { useTranslations } from 'next-intl';
import { transactionExplorerUrl } from '@/constants/urls';
import { Link } from '../ui/Link';

export function TransactionReference({ hash }: { hash: string }) {
  const t = useTranslations('transactionResult');
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <p className="type-caption text-text-secondary">{t('transaction')}</p>
      <p className="font-mono wrap-anywhere">{hash}</p>
      <Link external href={transactionExplorerUrl(hash)}>
        {t('viewTransaction')}
      </Link>
    </div>
  );
}
