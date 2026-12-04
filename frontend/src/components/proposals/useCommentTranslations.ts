'use client';
import { useTranslations } from 'next-intl';
export function useCommentTranslations() {
  return useTranslations('proposalComments');
}
