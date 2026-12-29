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
    <div className="type-caption gap-space-2 grid grid-cols-[5rem_minmax(0,1fr)_auto] items-center">
      <span>{label}</span>
      <span
        aria-hidden="true"
        className="bg-surface-sunken rounded-pill h-2 overflow-hidden"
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
