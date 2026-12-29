import type { ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { cx } from '@/components/ui/classes';
import type { TransactionKind } from '@/lib/transactions/receipts';
import type { TransactionSummary } from '@/lib/transactions/status';
import { stateLook } from './stateLook';
import './transactions.css';

const tile =
  'type-body-small relative flex min-w-0 flex-col justify-between rounded-medium border p-space-3 leading-tight wrap-anywhere';
// Every tile after the first is joined to the one before it.
const link =
  "before:bg-border-control before:absolute before:top-1/2 before:right-full before:h-0.5 before:w-3.5 before:content-[''] md:before:w-5.5";

function Tile({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        tile,
        'border-border-subtle bg-surface-page text-text-secondary w-24 shrink-0 md:w-29',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** How many later blocks are drawn one by one before the rest are counted. */
const DRAWN = 5;
const TAIL = 3;

/** The chain around the transaction. Decorative: the page says it all in text. */
export function ChainTrack({
  kind,
  summary,
}: {
  kind: TransactionKind | 'public';
  summary: TransactionSummary;
}) {
  const t = useTranslations('transactionPage');
  const format = useFormatter();
  const { state, block, confirmations } = summary;
  const chip = t(`chip.${kind}`);
  const look = stateLook[state];
  const later = block ? confirmations - 1 : 0;
  const drawn = later <= DRAWN ? later : TAIL;
  const earlier = [2, 1].map((back) => (
    <Tile
      key={`before-${back}`}
      className={cx('hidden md:flex', back === 1 && link)}
    >
      {block && <span className="type-mono-small">#{block.height - back}</span>}
      <span>{t('blockEarlier')}</span>
    </Tile>
  ));
  return (
    <div
      aria-hidden="true"
      className="gap-space-4 md:gap-space-5 flex h-28 items-stretch overflow-hidden md:h-31"
    >
      {earlier}
      {block ? (
        <div
          className={cx(
            tile,
            link,
            'text-action-on-primary border-transparent max-md:flex-1 max-md:before:hidden md:w-47 md:shrink-0',
            state === 'settled'
              ? 'bg-status-success text-status-success-bg'
              : 'bg-action-primary',
          )}
        >
          <span className="type-mono-small">#{block.height}</span>
          <span>
            <strong className="type-label block">{chip}</strong>
            {t(state === 'settled' ? 'slot.settled' : 'slot.recorded')}
          </span>
        </div>
      ) : (
        <div
          data-chasing={look.spin || undefined}
          className={cx(
            tile,
            link,
            look.text,
            'tx-slot items-start border-2 border-dashed border-current max-md:flex-1 max-md:before:hidden md:w-47 md:shrink-0',
          )}
        >
          <span
            className={cx(
              look.fill,
              'type-label text-action-on-primary rounded-small px-space-3 py-space-1 max-w-[calc(100%-1.5rem)]',
            )}
          >
            {chip}
          </span>
          <span className="text-text-secondary">
            {state === 'refused' || state === 'unknown'
              ? t(`status.${state}`)
              : t(state === 'slow' ? 'slot.slow' : 'slot.waiting')}
          </span>
        </div>
      )}
      {block && later > DRAWN && (
        <Tile
          className={cx(
            link,
            'w-14! items-center justify-center! border-dashed md:w-19.5!',
          )}
        >
          +{format.number(later - TAIL)}
        </Tile>
      )}
      {block &&
        Array.from({ length: drawn }, (_, index) => {
          const height = block.height + later - drawn + index + 1;
          const newest = index === drawn - 1;
          return (
            <Tile
              key={height}
              className={cx(
                link,
                newest ? 'tx-block-new' : 'hidden md:flex',
                // The narrowest phones have room for the count or the block, not both.
                newest && later > DRAWN && 'mobile:flex hidden',
              )}
            >
              <span className="type-mono-small">#{height}</span>
              <span>{t('blockLater')}</span>
            </Tile>
          );
        })}
    </div>
  );
}
