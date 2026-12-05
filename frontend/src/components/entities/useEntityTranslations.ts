'use client';

import { useTranslations } from 'next-intl';

export function useEntityTranslations() {
  return useTranslations('entityParts');
}
