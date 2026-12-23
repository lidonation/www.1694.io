import { badgeClass } from '@/components/ui/Badge';
import { cx } from '@/components/ui/classes';
import { statusClasses } from '@/components/ui/statusClasses';
import type { Change } from './projectActivity';

export function ChangeBadge({
  kind,
  children,
}: {
  kind: Change['kind'];
  children: string;
}) {
  return (
    <span
      className={cx(
        badgeClass,
        statusClasses[kind === 'new' ? 'info' : 'success'],
      )}
    >
      {children}
    </span>
  );
}
