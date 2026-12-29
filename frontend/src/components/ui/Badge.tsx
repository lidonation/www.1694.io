import { cx } from './classes';
import { Icon } from './Icon';
import type { BadgeMark, BadgeProps } from './feedback.types';
import { statusClasses } from './statusClasses';

export type { BadgeProps } from './feedback.types';

/** Shared badge shape; pair it with a colour from statusClasses or a token. */
export const badgeClass =
  'type-caption-strong inline-flex min-h-6 max-w-full items-center gap-space-1 rounded-small px-space-2 py-space-1';

function Mark({ mark }: { mark: BadgeMark }) {
  if (mark === 'tick')
    return (
      <span
        aria-hidden="true"
        data-mark={mark}
        className="inline-flex shrink-0 [&>svg]:size-3"
      >
        <Icon name="check" size={16} />
      </span>
    );
  return (
    <span
      aria-hidden="true"
      data-mark={mark}
      className={cx(
        'shrink-0 forced-colors:border',
        mark === 'dash' ? 'h-0.5 w-2' : 'size-2',
        mark === 'ring' ? 'border-2 border-current' : 'bg-current',
        mark !== 'square' && 'rounded-pill',
      )}
    />
  );
}

export function Badge({ kind, mark, outlined, children }: BadgeProps) {
  const implied = kind === 'neutral' || kind === 'success' ? 'dot' : 'square';
  return (
    <span
      data-outlined={outlined || undefined}
      className={cx(
        badgeClass,
        outlined
          ? 'border-border-control text-text-secondary border bg-transparent'
          : statusClasses[kind],
      )}
    >
      <Mark mark={mark ?? implied} />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  );
}
