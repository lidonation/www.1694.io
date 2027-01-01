'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { SelectButton } from '@/components/ui/SelectButton';
import { Switch } from '@/components/ui/Switch';
import { awardSources } from '@/lib/entityBodyOfWork';
import {
  networkLinkKinds,
  type EntityDirectoryState,
} from '@/lib/entityDirectory';
import type { NetworkView } from '@/lib/entityNetwork';
import { networkYears, undatedAwards } from '@/lib/entityNetworkView';
import { useSourceName } from '../bodyOfWork/useSourceName';

const any = 'all';

function Toggle({
  on,
  onChange,
  children,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="type-body-small gap-space-2 inline-flex min-h-11 cursor-pointer items-center">
      <Switch checked={on} onCheckedChange={onChange} />
      {children}
    </label>
  );
}

/** The filters that only the network has. */
export function NetworkFilters({
  view,
  state,
  onChange,
}: {
  view: NetworkView;
  state: EntityDirectoryState;
  onChange: (changes: Partial<EntityDirectoryState>) => void;
}) {
  const t = useTranslations('entityDirectory.network');
  const sourceName = useSourceName();
  const undated = undatedAwards(view, state.source);
  const years = networkYears(view);
  // A shared address can name a year that no link has.
  if (state.until && !years.includes(state.until)) {
    years.push(state.until);
    years.sort().reverse();
  }
  const select = <Value extends string>(
    key: 'source' | 'link' | 'until',
    label: string,
    everything: string,
    values: readonly Value[],
    name: (value: Value) => string,
  ) => (
    <SelectButton
      label={label}
      value={state[key] ?? any}
      options={[
        { value: any, label: everything },
        ...values.map((value) => ({ value, label: name(value) })),
      ]}
      onValueChange={(value) =>
        onChange({ [key]: value === any ? undefined : value })
      }
    />
  );
  return (
    <div
      role="group"
      aria-label={t('filters.label')}
      className="gap-space-2 flex min-w-0 basis-full flex-col"
    >
      <div className="gap-x-space-4 gap-y-space-3 flex min-w-0 flex-wrap items-center">
        {select(
          'source',
          t('filters.source'),
          t('filters.allSources'),
          awardSources,
          sourceName,
        )}
        {select(
          'link',
          t('filters.link'),
          t('filters.allLinks'),
          networkLinkKinds,
          (kind) => t(`legend.${kind}`),
        )}
        {years.length > 0 &&
          select(
            'until',
            t('filters.year'),
            t('filters.allYears'),
            years,
            (year) => t('filters.upTo', { year }),
          )}
        {(undated > 0 || state.undated) && (
          <Toggle
            on={!state.undated}
            onChange={(on) => onChange({ undated: on ? undefined : 'off' })}
          >
            {t('filters.undated', { count: undated })}
          </Toggle>
        )}
        <Toggle
          on={!state.people}
          onChange={(on) => onChange({ people: on ? undefined : 'off' })}
        >
          {t('filters.people')}
        </Toggle>
      </div>
      {(state.until || state.undated) && (
        <p className="type-caption text-text-secondary">
          {t('filters.yearNote')}
        </p>
      )}
    </div>
  );
}
