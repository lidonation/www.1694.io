'use client';
import { useTranslations } from 'next-intl';
import english from '../../messages/en.json';
const source = english.proposalGroups as Record<string, Record<string, string>>;
export function useFundingGroupCopy() {
  const t = useTranslations('proposalGroups');
  return (
    slug: string | undefined,
    field: string,
    value: string | undefined,
  ) => {
    if (!slug || !value || source[slug]?.[field] !== value) return value;
    return t(`${slug}.${field}`);
  };
}
