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
    <Field className="flex min-w-0 flex-col gap-2">
      <FieldLabel className="type-label">{label}</FieldLabel>
      <RadioGroup
        value={value}
        onValueChange={(next) => {
          if (typeof next === 'string') onValueChange(next);
        }}
        className="flex min-w-0 flex-col gap-2"
      >
        {options.map((option) => (
          <label
            key={option.value}
            data-choice-id={option.value}
            data-slot="label"
            className="border-border-control bg-surface-sunken rounded-medium flex min-h-11 min-w-0 cursor-pointer items-start gap-3 border p-3 wrap-anywhere"
          >
            <Radio
              value={option.value}
              className={`border-border-control bg-surface-raised mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border ${focusRing}`}
            >
              <RadioIndicator className="bg-action-primary size-2.5 rounded-full" />
            </Radio>
            {option.label}
          </label>
        ))}
      </RadioGroup>
    </Field>
  );
}
