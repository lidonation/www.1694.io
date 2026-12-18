import { ADAHandleChip, parseDisplayHandle } from '../ui/ADAHandleChip';
import { cx } from '../ui/classes';

type Props = {
  handle?: ReturnType<typeof parseDisplayHandle>;
  size?: 'inline' | 'label';
  className?: string;
  compact?: boolean;
};

// Keep the same box for empty, pending and resolved lookups. The placeholder
// has no visible loading treatment or announcement for passive enrichment.
export function StableHandleSlot({
  handle,
  size = 'inline',
  className,
  compact,
}: Props) {
  return (
    <span
      data-handle-slot=""
      aria-hidden={handle ? undefined : true}
      className={cx(
        'inline-flex shrink-0 items-center rounded-full',
        compact ? 'w-[min(9rem,45%)]' : 'w-36 max-w-full',
        size === 'inline' ? 'h-5' : 'h-[26px]',
        className,
      )}
    >
      {handle && <ADAHandleChip handle={handle} size={size} />}
    </span>
  );
}
