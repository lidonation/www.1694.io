'use client';

import { useId, type ReactNode } from 'react';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { Icon } from '@/components/ui/Icon';
import { cx, focusRing } from '@/components/ui/classes';

export function PreferenceChips<T extends string>({
  label,
  description,
  options,
  value,
  onChange,
  example,
}: {
  label: string;
  description?: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  example?: ReactNode;
}) {
  const descriptionId = useId();
  return (
    <Field className="flex flex-col gap-2">
      <FieldLabel className="type-label text-text-primary">{label}</FieldLabel>
      {description && (
        <p id={descriptionId} className="type-caption text-text-secondary">
          {description}
        </p>
      )}
      <RadioGroup
        value={value}
        aria-describedby={description ? descriptionId : undefined}
        onValueChange={(next) => {
          const option = options.find((item) => item.value === next);
          if (option) onChange(option.value);
        }}
        className="flex flex-wrap gap-2"
      >
        {options.map((option) => (
          <Radio
            key={option.value}
            value={option.value}
            className={cx(
              'type-body-small rounded-pill border-border-control bg-surface-raised text-text-primary data-checked:border-action-primary ui-hover:bg-surface-sunken inline-flex h-9 cursor-pointer items-center gap-2 border px-3 data-checked:border-2 data-checked:px-[11px] data-checked:font-semibold',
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
      {example && <p className="type-caption text-text-secondary">{example}</p>}
    </Field>
  );
}
