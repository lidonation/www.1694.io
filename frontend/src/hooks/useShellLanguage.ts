'use client';

import { usePathname, useRouter } from '@/navigation';
import { isLocale } from '@/constants/locales';
import { setPreference } from '@/lib/preferences/store';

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
    if (!isLocale(value)) return;
    setPreference('language', value);
    router.replace(
      `${pathname}${window.location.search}${window.location.hash}`,
      { locale: value },
    );
  };
}
