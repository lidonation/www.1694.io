import { useFormatter } from 'next-intl';
import { cx } from '@/components/ui/classes';

export function FigureBar({
  label,
  value,
  total,
  tone,
}: {
  label: string;
  value: number;
  total: number;
  tone?: string;
}) {
  const format = useFormatter();
  return (
    <div className="type-caption grid grid-cols-[5rem_minmax(0,1fr)_auto] items-center gap-2">
      <span>{label}</span>
      <span
        aria-hidden="true"
        className="bg-surface-sunken h-2 overflow-hidden rounded-full"
      >
        <span
          className={cx('block h-full', tone ?? 'bg-action-primary')}
          style={{
            width: `${total > 0 ? Math.min(100, (100 * value) / total) : 0}%`,
          }}
        />
      </span>
      <span>{format.number(value)}</span>
    </div>
  );
}
