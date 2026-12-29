'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
} from '@ui-sdk/react/combobox';
import { Icon } from '@/components/ui/Icon';
import { cx, focusRing, inputBase } from '@/components/ui/classes';
import type { AiModelCatalog } from '@/services/requests/aiAssist';

const DEFAULT = 'site-default';

export function AiModelPicker({
  catalog,
  model,
  onChange,
  disabled,
}: {
  catalog: AiModelCatalog;
  model: string | null;
  onChange: (model: string | null) => void;
  disabled: boolean;
}) {
  const t = useTranslations('votingCenter.assist');
  const hint = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const defaultName =
    catalog.models.find((item) => item.id === catalog.defaultModel)?.name ??
    catalog.defaultModel;
  const defaultLabel = `${t('modelDefault')} — ${defaultName}`;
  const selectedLabel = model
    ? (catalog.models.find((item) => item.id === model)?.name ?? model)
    : defaultLabel;
  const options = [
    { id: DEFAULT, name: defaultLabel, detail: catalog.defaultModel },
    ...catalog.models.map((item) => ({ ...item, detail: item.id })),
  ];
  return (
    <Combobox
      value={model ?? DEFAULT}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch('');
      }}
      query={open ? search : selectedLabel}
      onQueryChange={(next, details) => {
        if (details.reason === 'input-change') setSearch(next);
      }}
      onValueChange={(value) => onChange(value === DEFAULT ? null : value)}
      disabled={disabled}
    >
      <div className="gap-space-2 flex min-w-0 flex-col">
        <ComboboxLabel className="type-label">{t('modelLabel')}</ComboboxLabel>
        <p id={hint} className="type-caption text-text-secondary">
          {t('modelHint')}
        </p>
        <div className="relative min-w-0">
          <ComboboxInput
            className={cx(
              inputBase,
              'rounded-medium ps-space-3 pe-space-7 min-h-11 w-full',
            )}
            aria-describedby={hint}
            placeholder={t('modelSearch')}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            onClick={() => setOpen(true)}
          />
          <ComboboxTrigger
            className={cx(
              'rounded-small text-text-secondary absolute inset-y-0 end-0 grid w-11 place-items-center',
              focusRing,
            )}
            aria-label={t('modelSearch')}
          >
            <Icon name="chevron-down" size={16} />
          </ComboboxTrigger>
        </div>
      </div>
      <ComboboxContent className="bg-surface-raised border-border-control text-text-primary rounded-medium p-space-2 max-h-72 [width:var(--anchor-width)] max-w-[calc(100vw-2rem)] min-w-0 overflow-auto overscroll-contain border shadow-lg">
        <ComboboxEmpty className="type-body-small text-text-secondary px-space-3 py-space-4 hidden data-empty:block">
          {t('modelEmpty')}
        </ComboboxEmpty>
        <ComboboxList>
          {options.map((option) => (
            <ComboboxItem
              key={option.id}
              value={option.id}
              label={option.name}
              keywords={[option.detail]}
              className="type-body-small rounded-small data-highlighted:bg-surface-sunken gap-space-2 px-space-3 py-space-2 flex min-h-12 cursor-pointer items-center justify-between"
            >
              <span className="min-w-0">
                <span className="block font-medium break-words">
                  {option.name}
                </span>
                <span className="type-caption text-text-secondary block break-all">
                  {option.detail}
                </span>
              </span>
              <ComboboxItemIndicator className="shrink-0">
                <Icon name="check" size={16} />
              </ComboboxItemIndicator>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
