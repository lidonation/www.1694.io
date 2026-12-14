import type { HTMLAttributes } from 'react';
import { cx } from '@/components/ui/classes';

export type VoteSplitSegment = {
  key: string;
  count: number | null;
  tone: string;
};

/**
 * Decorative stacked bar splitting a total across vote choices. Each segment
 * grows in proportion to its count; empty and unknown counts are left out, and
 * nothing renders when no segment has a count. Pair it with visible figures:
 * the bar is hidden from assistive technology.
 */
export function VoteSplitBar({
  segments,
  className,
  segmentClassName,
  ...rest
}: {
  segments: readonly VoteSplitSegment[];
  segmentClassName?: string;
} & Omit<HTMLAttributes<HTMLDivElement>, 'children'>) {
  const shown = segments.filter(
    (segment): segment is VoteSplitSegment & { count: number } =>
      segment.count !== null && segment.count > 0,
  );
  if (shown.length === 0) return null;
  return (
    <div
      {...rest}
      aria-hidden="true"
      className={cx('flex h-2 w-full', className)}
    >
      {shown.map(({ key, count, tone }) => (
        <span
          key={key}
          data-ballot-segment={key}
          className={cx('h-full min-w-0', tone, segmentClassName)}
          style={{ flexGrow: count, flexBasis: 0 }}
        />
      ))}
    </div>
  );
}
