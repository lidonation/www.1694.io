import { cx } from './classes';
import type { BadgeProps } from './feedback.types';
import { statusClasses } from './statusClasses';

export type { BadgeProps } from './feedback.types';

/** Shared badge shape; pair it with a colour from statusClasses or a token. */
export const badgeClass =
  'type-caption-strong inline-flex min-h-6 max-w-full items-center gap-1 rounded px-2 py-1';

export function Badge({ kind, children }: BadgeProps) {
  const dot = kind === 'neutral' || kind === 'success';
  return (
    <span className={cx(badgeClass, statusClasses[kind])}>
      <span
        aria-hidden="true"
        data-mark={dot ? 'dot' : 'square'}
        className={cx(
          'size-2 shrink-0 bg-current forced-colors:border',
          dot && 'rounded-full',
        )}
      />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  );
}
