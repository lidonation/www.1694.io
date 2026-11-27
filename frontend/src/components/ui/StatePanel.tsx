import { Button } from './Button';
import { cx } from './classes';
import type { StatePanelProps } from './feedback.types';

export type { StatePanelProps } from './feedback.types';

export function StatePanel({
  title,
  children,
  actions = [],
  headingLevel = 3,
  variant = 'panel',
}: StatePanelProps) {
  const Heading = `h${headingLevel}` as 'h1' | 'h2' | 'h3';
  return (
    <div
      className={cx(
        'text-text-primary flex min-w-0 flex-col items-start gap-3 wrap-anywhere',
        variant === 'panel' &&
          'border-border-subtle bg-surface-raised rounded-lg border p-5',
      )}
    >
      <Heading
        className={variant === 'page' ? 'type-title-xl' : 'type-title-sm'}
      >
        {title}
      </Heading>
      <div
        className={cx(
          'text-text-secondary w-full',
          variant === 'page' ? 'type-body' : 'type-body-small',
        )}
      >
        {children}
      </div>
      {actions.length > 0 ? (
        <div
          className={cx(
            'flex max-w-full flex-wrap gap-3',
            variant === 'page' && 'mt-space-3',
          )}
        >
          <Button {...actions[0]!} />
          {actions[1] ? <Button {...actions[1]} /> : null}
        </div>
      ) : null}
    </div>
  );
}
