'use client';

import { Toggle, ToggleGroup } from '@ui-sdk/react/toggle';
import { cx, focusRing } from './classes';

/** One choice from a few short ones that filter what is shown. */
export function SegmentedControl<Value extends string>({
  label,
  options,
  value,
  onValueChange,
}: {
  label: string;
  options: readonly { value: NoInfer<Value>; label: string }[];
  value: Value;
  onValueChange: (value: NoInfer<Value>) => void;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={([next]) => {
        if (next) onValueChange(next as Value);
      }}
      className="border-border-control rounded-large flex w-fit max-w-full flex-wrap overflow-hidden border"
    >
      {options.map((option) => (
        <Toggle
          key={option.value}
          value={option.value}
          className={cx(
            'type-label text-text-primary not-data-pressed:ui-hover:bg-surface-sunken data-pressed:bg-action-primary data-pressed:text-action-on-primary ui-focus:-outline-offset-4 px-space-4 min-h-11 cursor-pointer',
            focusRing,
          )}
        >
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
