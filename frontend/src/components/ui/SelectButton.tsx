'use client';

import { Fragment } from 'react';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { useTranslations } from 'next-intl';
import { cx, outlinedControl } from './classes';
import type {
  MultiSelectButtonProps,
  SelectButtonProps,
  SelectOption,
} from './controls.types';
import { Icon } from './Icon';

export type { SelectButtonProps, SelectOption } from './controls.types';

function groupsOf(options: SelectOption[]) {
  const groups = new Map<string, SelectOption[]>();
  for (const option of options) {
    const key = option.group ?? '';
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  return [...groups];
}

function Item({ option }: { option: SelectOption }) {
  return (
    <SelectItem
      value={option.value}
      className={cx(
        'type-body rounded-small gap-space-4 py-space-2 ps-space-4 pe-space-3 flex min-h-11 shrink-0 cursor-pointer items-center justify-between',
        'not-data-selected:data-highlighted:bg-state-hover data-selected:bg-surface-sunken data-selected:font-semibold',
        'ui-focus:outline-2 ui-focus:-outline-offset-2 ui-focus:outline-focus-ring',
      )}
    >
      {option.label}
      <SelectItemIndicator className="text-action-primary flex">
        <Icon name="check" size={16} />
      </SelectItemIndicator>
    </SelectItem>
  );
}

const triggerClass =
  'type-label rounded-pill gap-space-2 py-space-2 ps-space-4 pe-space-3 inline-flex min-h-10 max-w-full shrink-0 cursor-pointer items-center text-start data-disabled:cursor-not-allowed';

function Options({ options }: { options: SelectOption[] }) {
  return (
    <SelectContent
      align="start"
      sideOffset={4}
      className="rounded-medium border-border-control bg-surface-raised text-text-primary p-space-2 max-h-80 min-w-55 overflow-y-auto border"
    >
      {groupsOf(options).map(([group, items], index) =>
        group ? (
          <Fragment key={group}>
            {index > 0 && (
              <SelectSeparator className="bg-border-subtle my-space-2 h-px" />
            )}
            <SelectGroup>
              <SelectGroupLabel className="type-caption-strong text-text-secondary px-space-4 py-space-2">
                {group}
              </SelectGroupLabel>
              {items.map((option) => (
                <Item key={option.value} option={option} />
              ))}
            </SelectGroup>
          </Fragment>
        ) : (
          items.map((option) => <Item key={option.value} option={option} />)
        ),
      )}
    </SelectContent>
  );
}

function LabelledValue({
  label,
  summary,
}: {
  label: string;
  summary?: (count: number) => string;
}) {
  const t = useTranslations('ui');
  return (
    <span>
      {t.rich('labelledValue', {
        label,
        value: () => (
          <SelectValue>
            {summary
              ? (state) =>
                  state.labels.length > 1
                    ? summary(state.labels.length)
                    : state.label
              : undefined}
          </SelectValue>
        ),
      })}
    </span>
  );
}

export function SelectButton({
  label,
  showLabel,
  labelAboveOnMobile,
  options,
  value,
  defaultValue,
  onValueChange,
  name,
  disabled,
  'data-preview': preview,
}: SelectButtonProps) {
  return (
    <Select
      items={options}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => {
        if (typeof next === 'string') onValueChange?.(next);
      }}
      name={name}
      disabled={disabled}
    >
      <SelectLabel
        className={
          labelAboveOnMobile
            ? 'type-label mb-space-2 block md:sr-only'
            : 'sr-only'
        }
      >
        {label}
      </SelectLabel>
      <SelectTrigger
        data-preview={preview}
        className={cx(
          triggerClass,
          labelAboveOnMobile && 'w-full',
          outlinedControl,
        )}
      >
        {showLabel && labelAboveOnMobile && (
          <>
            <span className="hidden min-w-0 md:inline">
              <LabelledValue label={label} />
            </span>
            <span className="min-w-0 md:hidden">
              <SelectValue />
            </span>
          </>
        )}
        {showLabel && !labelAboveOnMobile && <LabelledValue label={label} />}
        {!showLabel && <SelectValue />}
        <span className="ms-auto shrink-0">
          <Icon name="chevron-down" size={16} />
        </span>
      </SelectTrigger>
      <Options options={options} />
    </Select>
  );
}

/** As `SelectButton`, for one or more choices. The list stays open while they are toggled. */
export function MultiSelectButton({
  label,
  options,
  value,
  onValueChange,
  summary,
  disabled,
  'data-preview': preview,
}: MultiSelectButtonProps) {
  return (
    <Select
      multiple
      items={options}
      value={value}
      onValueChange={(next, details) => {
        const chosen = options
          .map((option) => option.value)
          .filter((option) => next.includes(option));
        if (chosen.length) onValueChange(chosen);
        else details.cancel();
      }}
      disabled={disabled}
    >
      <SelectLabel className="sr-only">{label}</SelectLabel>
      <SelectTrigger
        data-preview={preview}
        className={cx(triggerClass, outlinedControl)}
      >
        <LabelledValue label={label} summary={summary} />
        <span className="ms-auto shrink-0">
          <Icon name="chevron-down" size={16} />
        </span>
      </SelectTrigger>
      <Options options={options} />
    </Select>
  );
}
