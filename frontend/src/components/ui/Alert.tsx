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
        'type-body-small flex min-w-0 flex-col gap-1 rounded-lg border px-4 py-3 wrap-anywhere',
        statusClasses[kind],
      )}
    >
      <p className="font-semibold">{title}</p>
      <p>{children}</p>
    </div>
  );
}
