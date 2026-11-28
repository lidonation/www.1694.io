'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Modal } from '@/components/ui/Modal';
import { RadioGroup } from '@/components/ui/RadioGroup';
import type { SelectOption } from '@/components/ui/controls.types';
import { QUERY_KEYS } from '@/constants/queryKeys';
import {
  appliedDirectoryFilters,
  type DirectoryFilterKey,
  type DirectoryFilterState,
} from '@/lib/directory';
import { getDRepsTotal } from '@/services/requests/getDreps';

export type DirectoryChoiceGroup = {
  key: Exclude<DirectoryFilterKey, 'includeRetired'>;
  label: string;
  options: SelectOption[];
};

type Props = {
  query: string;
  filters: DirectoryFilterState;
  groups: DirectoryChoiceGroup[];
  // The option value that stands for no filter.
  any: string;
  onApply: (filters: DirectoryFilterState) => void;
};

export function DirectoryFilterSheet({
  query,
  filters,
  groups,
  any,
  onApply,
}: Props) {
  const t = useTranslations('directory.toolbar');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(filters);
  const { data: total } = useQuery({
    queryKey: [QUERY_KEYS.getDRepsTotalKey, 'total', query, pending],
    queryFn: () => getDRepsTotal({ query, ...pending }),
    enabled: open,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  return (
    <Modal
      title={t('sheetTitle')}
      open={open}
      onOpenChange={(next) => {
        if (next) setPending(filters);
        setOpen(next);
      }}
      trigger={
        <Button variant="secondary">
          {t('filtersButton', {
            count: appliedDirectoryFilters(filters).length,
          })}
        </Button>
      }
      actions={
        <Button
          fullWidth
          onClick={() => {
            setOpen(false);
            onApply(pending);
          }}
        >
          {total === undefined ? t('showUnknown') : t('show', { count: total })}
        </Button>
      }
    >
      <div className="gap-space-4 flex flex-col">
        {groups.map(({ key, label, options }) => (
          <RadioGroup
            key={key}
            label={label}
            options={options}
            value={pending[key] ?? any}
            onValueChange={(value) =>
              setPending({
                ...pending,
                [key]: value === any ? undefined : value,
              })
            }
          />
        ))}
        <Checkbox
          label={t('includeRetired')}
          checked={Boolean(pending.includeRetired)}
          onCheckedChange={(checked) =>
            setPending({
              ...pending,
              includeRetired: checked ? 'true' : undefined,
            })
          }
        />
      </div>
    </Modal>
  );
}
