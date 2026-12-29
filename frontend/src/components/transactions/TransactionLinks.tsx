'use client';

import { useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/IconButton';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { useCopyOutcome } from '@/hooks/useCopyOutcome';
import { useExternalLinks } from '@/hooks/useExternalLinks';

const short = (hash: string) => `${hash.slice(0, 10)}…${hash.slice(-8)}`;

/** The hash with a copy button, and the explorer the reader prefers. */
export function TransactionLinks({
  hash,
  explorer = true,
}: {
  hash: string;
  /** Off when the transaction never reached the chain. */
  explorer?: boolean;
}) {
  const t = useTranslations('transactionPage.receipt');
  const { copy, outcome } = useCopyOutcome();
  const { link } = useExternalLinks();
  const handoff = link('transaction', hash);
  return (
    <div className="gap-x-space-4 gap-y-space-1 flex min-w-0 flex-wrap items-center justify-between">
      <span className="gap-space-2 flex min-w-0 items-center">
        <span aria-hidden="true" className="type-mono wrap-anywhere">
          {short(hash)}
        </span>
        <span className="sr-only">{hash}</span>
        <IconButton
          icon={outcome === 'copied' ? 'check' : 'copy'}
          label={t('copy')}
          onClick={() => void copy(hash)}
        />
        <span role="status" className="type-caption text-text-secondary">
          {outcome && t(outcome)}
        </span>
      </span>
      {explorer && (
        <span className="inline-flex min-h-11 items-center">
          <ExternalLink
            handoff={handoff}
            label={t('view', { explorer: handoff.destination })}
          />
        </span>
      )}
    </div>
  );
}
