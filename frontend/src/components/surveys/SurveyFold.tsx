import type { ReactNode } from 'react';
import { cx, focusRing } from '@/components/ui/classes';

// Reference material a reader opens on purpose, one line until then.
export function SurveyFold({
  id,
  title,
  note,
  open,
  children,
}: {
  id?: string;
  title: string;
  note?: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      open={open}
      className="group border-border-subtle scroll-mt-24 border-y not-first:-mt-px"
    >
      <summary
        className={cx(
          'flex cursor-pointer list-none items-baseline gap-4 py-4 [&::-webkit-details-marker]:hidden',
          focusRing,
        )}
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="type-title-sm">{title}</h2>
          {note && (
            <span className="type-body-small text-text-secondary">{note}</span>
          )}
        </span>
        <span aria-hidden="true" className="text-action-primary">
          <span className="group-open:hidden">+</span>
          <span className="hidden group-open:inline">−</span>
        </span>
      </summary>
      <div className="space-y-4 pb-6">{children}</div>
    </details>
  );
}
