'use client';

import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { Icon } from '@/components/ui/Icon';
import { cx, focusRing } from '@/components/ui/classes';

export function PreferenceChips<T extends string>({
  label,
  descriptionId,
  options,
  value,
  onChange,
}: {
  label: string;
  descriptionId?: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <Field>
      <FieldLabel className="sr-only">{label}</FieldLabel>
      <RadioGroup
        value={value}
        aria-describedby={descriptionId}
        onValueChange={(next) => {
          const option = options.find((item) => item.value === next);
          if (option) onChange(option.value);
        }}
        className="gap-space-2 flex flex-wrap"
      >
        {options.map((option) => (
          <Radio
            key={option.value}
            value={option.value}
            className={cx(
              'type-body-small rounded-pill border-border-control bg-surface-raised text-text-primary data-checked:border-action-primary ui-hover:bg-surface-sunken gap-space-2 px-space-3 data-checked:ring-action-primary inline-flex h-9 cursor-pointer items-center border data-checked:font-semibold data-checked:ring-1 data-checked:ring-inset',
              focusRing,
            )}
          >
            <RadioIndicator className="text-action-primary flex">
              <Icon name="check" size={16} />
            </RadioIndicator>
            {option.label}
          </Radio>
        ))}
      </RadioGroup>
    </Field>
  );
}
