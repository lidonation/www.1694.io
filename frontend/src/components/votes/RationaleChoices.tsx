'use client';

import type { ReactNode } from 'react';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { focusRing } from '@/components/ui/classes';

export function RationaleChoices({
  label,
  value,
  onValueChange,
  options,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: ReactNode }[];
}) {
  return (
    <Field className="gap-space-2 flex min-w-0 flex-col">
      <FieldLabel className="type-label">{label}</FieldLabel>
      <RadioGroup
        value={value}
        onValueChange={(next) => {
          if (typeof next === 'string') onValueChange(next);
        }}
        className="gap-space-2 flex min-w-0 flex-col"
      >
        {options.map((option) => (
          <label
            key={option.value}
            data-choice-id={option.value}
            data-slot="label"
            className="border-border-control bg-surface-sunken rounded-medium gap-space-3 p-space-3 flex min-h-11 min-w-0 cursor-pointer items-start border wrap-anywhere"
          >
            <Radio
              value={option.value}
              className={`border-border-control bg-surface-raised mt-space-1 rounded-pill flex size-5 shrink-0 items-center justify-center border ${focusRing}`}
            >
              <RadioIndicator className="bg-action-primary rounded-pill size-2.5" />
            </Radio>
            {option.label}
          </label>
        ))}
      </RadioGroup>
    </Field>
  );
}
