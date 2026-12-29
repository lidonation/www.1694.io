import type { CSSProperties } from 'react';
import { cx } from '@/components/ui/classes';
import {
  SETTLED_CONFIRMATIONS,
  type TransactionView,
} from '@/lib/transactions/status';
import { stateLook } from './stateLook';
import './transactions.css';

/** One segment per confirmation. The count beside it says the same in words. */
export function ConfirmationBar({
  state,
  confirmations,
}: Pick<TransactionView, 'state' | 'confirmations'>) {
  const { fill, spin } = stateLook[state];
  const halted = state === 'slow' || state === 'refused' || state === 'dropped';
  return (
    <div
      aria-hidden="true"
      data-chasing={spin || undefined}
      className="tx-bar gap-space-1 grid"
    >
      {Array.from({ length: SETTLED_CONFIRMATIONS }, (_, index) => (
        <span
          key={index}
          style={{ '--segment': index } as CSSProperties}
          className={cx(
            'rounded-small h-1.5 transition-colors duration-300',
            halted
              ? cx(fill, 'opacity-45')
              : index < confirmations
                ? fill
                : 'bg-border-subtle',
          )}
        />
      ))}
    </div>
  );
}
