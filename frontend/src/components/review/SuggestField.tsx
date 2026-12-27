'use client';

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from '@ui-sdk/react/autocomplete';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@ui-sdk/react/field';
import { cx, inputBase } from '@/components/ui/classes';

export type Suggestion = { value: string; detail?: string };

/** A text field that offers earlier values and takes any other. */
export function SuggestField({
  id,
  label,
  description,
  value,
  onChange,
  suggestions,
  error,
  disabled,
  maxLength,
}: {
  id: string;
  label: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: Suggestion[];
  error?: string;
  disabled?: boolean;
  maxLength: number;
}) {
  return (
    <Field
      invalid={error ? true : undefined}
      disabled={disabled}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <FieldLabel className="type-label text-text-primary">{label}</FieldLabel>
      <Autocomplete
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        openOnFocus
      >
        <AutocompleteInput
          id={id}
          required
          maxLength={maxLength}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          className={cx(inputBase, 'rounded-medium px-3')}
        />
        <AutocompleteContent className="bg-surface-raised border-border-control text-text-primary rounded-medium max-h-72 [width:var(--anchor-width)] max-w-[calc(100vw-2rem)] min-w-0 overflow-auto overscroll-contain border p-1.5 shadow-lg">
          <AutocompleteEmpty className="type-body-small text-text-secondary hidden px-3 py-2 data-empty:block">
            No earlier match uses this. Check it for typing mistakes.
          </AutocompleteEmpty>
          <AutocompleteList>
            {suggestions.map((option) => (
              <AutocompleteItem
                key={option.value}
                value={option.value}
                label={option.value}
                keywords={option.detail ? [option.detail] : undefined}
                className="type-body-small rounded-small data-highlighted:bg-state-hover flex min-h-11 cursor-pointer flex-col justify-center px-3 py-2 wrap-anywhere"
              >
                <span translate="no">{option.value}</span>
                {option.detail ? (
                  <span className="type-caption text-text-secondary">
                    {option.detail}
                  </span>
                ) : null}
              </AutocompleteItem>
            ))}
          </AutocompleteList>
        </AutocompleteContent>
      </Autocomplete>
      {error ? (
        <FieldError match className="type-body-small text-status-danger">
          {error}
        </FieldError>
      ) : null}
      {description ? (
        <FieldDescription className="type-body-small text-text-secondary">
          {description}
        </FieldDescription>
      ) : null}
    </Field>
  );
}
