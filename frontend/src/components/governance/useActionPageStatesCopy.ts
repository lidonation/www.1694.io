'use client';

import { useMessages } from 'next-intl';
import { useFeatureTranslations } from '@/hooks/useFeatureTranslations';
import english from '../../../messages/governance-action-states.en.json';

/**
 * Page-state copy for the governance action page. Until #425 adds the
 * namespace to the catalogs, the English fallback is marked `lang="en"`.
 */
export function useActionPageStatesCopy() {
  const t = useFeatureTranslations('governanceActionStates', english);
  const messages = useMessages();
  const lang: 'en' | undefined = messages.governanceActionStates
    ? undefined
    : 'en';
  return { t, lang };
}
