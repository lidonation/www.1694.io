'use client';
import english from '../../messages/proposal-toolbar.en.json';
import { useFeatureTranslations } from './useFeatureTranslations';

// English-only until #389.
export function useProposalTranslations() {
  return useFeatureTranslations('proposalToolbar', english);
}
