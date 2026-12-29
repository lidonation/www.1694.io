'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { useId, useRef, useState, type RefObject } from 'react';
import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cx, outlinedControl } from '@/components/ui/classes';
import type { StatusKind } from '@/components/ui/feedback.types';
import { constitutionCompareHref } from '@/lib/constitutionReader';

export interface VersionOption {
  id: string;
  name: string;
  badge: { kind: StatusKind; label: string };
  line: string | null;
}

function VersionSummary({ option }: { option: VersionOption }) {
  return (
    <span className="type-caption text-text-secondary gap-x-space-2 gap-y-space-1 flex flex-wrap items-center">
      <Badge kind={option.badge.kind}>{option.badge.label}</Badge>
      {option.line ? <span>{option.line}</span> : null}
    </span>
  );
}

export function VersionPicker({
  label,
  options,
  value,
  onValueChange,
  triggerRef,
}: {
  label: string;
  options: VersionOption[];
  value: string | null;
  onValueChange: (value: string) => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const t = useConstitutionReaderTranslations();
  const chosen = options.find(({ id }) => id === value);
  return (
    <Select
      items={options.map(({ id, name }) => ({ value: id, label: name }))}
      value={value}
      placeholder={t('chooseVersion')}
      onValueChange={(next) => {
        if (typeof next === 'string') onValueChange(next);
      }}
    >
      <div className="gap-space-2 flex min-w-0 flex-col">
        <SelectLabel className="type-label">{label}</SelectLabel>
        <SelectTrigger
          ref={triggerRef}
          className={cx(
            'rounded-medium bg-surface-raised gap-space-3 px-space-3 py-space-2 flex min-h-14 w-full min-w-0 cursor-pointer items-center text-start',
            outlinedControl,
          )}
        >
          <span className="gap-space-1 flex min-w-0 flex-1 flex-col">
            <SelectValue
              className="type-body-strong truncate"
              lang={chosen ? 'en' : undefined}
            />
            {chosen ? (
              <VersionSummary option={chosen} />
            ) : (
              <span className="type-caption text-text-secondary">
                {t('chooseHint')}
              </span>
            )}
          </span>
          <span className="shrink-0" aria-hidden="true">
            <Icon name="chevron-down" size={16} />
          </span>
        </SelectTrigger>
      </div>
      <SelectContent
        align="start"
        sideOffset={4}
        className="rounded-medium border-border-subtle bg-surface-raised text-text-primary p-space-1 max-h-(--available-height) w-(--anchor-width) min-w-64 overflow-y-auto border shadow-lg"
      >
        {options.map((option) => (
          <SelectItem
            key={option.id}
            value={option.id}
            label={option.name}
            className={cx(
              'rounded-small gap-x-space-2 gap-y-space-1 px-space-3 py-space-3 grid cursor-pointer grid-cols-[20px_minmax(0,1fr)]',
              'not-data-selected:data-highlighted:bg-state-hover data-selected:bg-surface-sunken',
              'ui-focus:outline-2 ui-focus:-outline-offset-2 ui-focus:outline-focus-ring',
            )}
          >
            <SelectItemIndicator className="text-action-primary pt-space-1 row-span-2 flex">
              <Icon name="check" size={16} />
            </SelectItemIndicator>
            <span className="type-body-strong col-start-2" lang="en">
              {option.name}
            </span>
            <span className="col-start-2">
              <VersionSummary option={option} />
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Version history's Compare two versions (spec 13 §4 item 2, §2 item 12). */
export function VersionPickers({
  options,
  defaultFrom,
  defaultTo,
}: {
  options: VersionOption[];
  defaultFrom: string | null;
  defaultTo: string | null;
}) {
  const t = useConstitutionReaderTranslations();
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [missing, setMissing] = useState(false);
  const fromRef = useRef<HTMLButtonElement>(null);
  const toRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();
  const choose = (set: (id: string) => void) => (id: string) => {
    set(id);
    setMissing(false);
  };
  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className="rounded-medium border-border-subtle bg-surface-raised mb-space-5 gap-space-4 p-space-5 flex flex-col border"
    >
      <h3 id={titleId} className="type-title-sm">
        {t('compareBox')}
      </h3>
      <div className="gap-space-3 grid grid-cols-1 items-end md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <VersionPicker
          label={t('from')}
          options={options}
          value={from}
          onValueChange={choose(setFrom)}
          triggerRef={fromRef}
        />
        <div className="md:mb-space-2 justify-self-start">
          <Button
            variant="secondary"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
          >
            <Icon name="arrow-left-right" size={16} />
            {t('swap')}
          </Button>
        </div>
        <VersionPicker
          label={t('to')}
          options={options}
          value={to}
          onValueChange={choose(setTo)}
          triggerRef={toRef}
        />
      </div>
      <div>
        {from && to ? (
          <Button href={constitutionCompareHref(from, to)}>
            {t('compareBtn')}
          </Button>
        ) : (
          <Button
            aria-describedby={missing ? messageId : undefined}
            onClick={() => {
              setMissing(true);
              (from ? toRef : fromRef).current?.focus();
            }}
          >
            {t('compareBtn')}
          </Button>
        )}
      </div>
      <p
        id={messageId}
        role="status"
        className="type-body-small text-text-secondary"
      >
        {missing && !(from && to) ? t('chooseBoth') : null}
      </p>
    </div>
  );
}
