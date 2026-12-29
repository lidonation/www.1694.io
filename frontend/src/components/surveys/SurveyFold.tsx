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
          'gap-space-4 py-space-4 flex cursor-pointer list-none items-baseline [&::-webkit-details-marker]:hidden',
          focusRing,
        )}
      >
        <span className="gap-x-space-3 gap-y-space-1 flex min-w-0 flex-1 flex-wrap items-baseline">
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
      <div className="space-y-space-4 pb-space-5">{children}</div>
    </details>
  );
}
