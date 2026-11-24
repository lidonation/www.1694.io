import { Button } from './Button';
import type { StatePanelProps } from './feedback.types';

export type { StatePanelProps } from './feedback.types';

export function StatePanel({ title, children, actions = [] }: StatePanelProps) {
  return (
    <div className="border-border-subtle bg-surface-raised text-text-primary flex min-w-0 flex-col items-start gap-3 rounded-lg border p-5 wrap-anywhere">
      <h3 className="type-title-sm">{title}</h3>
      <p className="type-body-small text-text-secondary">{children}</p>
      {actions.length > 0 ? (
        <div className="flex max-w-full flex-wrap gap-3">
          <Button {...actions[0]!} />
          {actions[1] ? <Button {...actions[1]} /> : null}
        </div>
      ) : null}
    </div>
  );
}
