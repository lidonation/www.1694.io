import { cx } from './classes';
import type { AlertProps } from './feedback.types';
import { statusClasses } from './statusClasses';

export type { AlertProps } from './feedback.types';

export function Alert({ kind, title, children, announce = true }: AlertProps) {
  const role = kind === 'danger' ? 'alert' : 'status';
  return (
    <div
      role={announce ? role : undefined}
      className={cx(
        'type-body-small gap-space-1 px-space-4 py-space-3 rounded-medium flex min-w-0 flex-col border wrap-anywhere',
        statusClasses[kind],
      )}
    >
      <p className="font-semibold">{title}</p>
      <p>{children}</p>
    </div>
  );
}
