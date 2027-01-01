'use client';
import { useFundingGroupCopy } from './useFundingGroupCopy';
import { useProposalTranslations } from './useProposalTranslations';
import {
  proposalFilters,
  type FundingToolbarGroup,
} from '@/lib/proposalToolbar';

/** The filters of a group, in the language of the page where its catalogue text is translated. */
export function useProposalFilters(group: FundingToolbarGroup | undefined) {
  const t = useProposalTranslations();
  const copy = useFundingGroupCopy();
  return proposalFilters(group, t('onchain'), t('linked'), t('unlinked')).map(
    (filter) => ({
      ...filter,
      label:
        copy(group?.slug, `filter-${filter.key}`, filter.label) ?? filter.label,
      values: filter.values.map(({ value, label }) => ({
        value,
        label:
          copy(group?.slug, `filter-${filter.key}-${value}`, label) ?? label,
      })),
    }),
  );
}
