'use client';

import { usePathname, useRouter } from '@/navigation';
import { locales } from '@/constants/locales';
import { PREFERENCES_KEY } from '@/lib/theme/types';

export const languageNames = {
  en: 'English',
  de: 'Deutsch',
  ja: '日本語',
  sw: 'Kiswahili',
  zh: '简体中文',
  vi: 'Tiếng Việt',
};

export function useShellLanguage() {
  const pathname = usePathname();
  const router = useRouter();
  return (value: string) => {
    if (!locales.variants.some((language) => language === value)) return;
    let preferences: Record<string, unknown> = { v: 1 };
    try {
      const stored = JSON.parse(
        localStorage.getItem(PREFERENCES_KEY) || 'null',
      );
      if (stored?.v === 1 && !Array.isArray(stored)) preferences = stored;
    } catch {}
    try {
      localStorage.setItem(
        PREFERENCES_KEY,
        JSON.stringify({ ...preferences, language: value }),
      );
    } catch {}
    router.replace(
      `${pathname}${window.location.search}${window.location.hash}`,
      { locale: value },
    );
  };
}
