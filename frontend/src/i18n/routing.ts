import { defineRouting } from 'next-intl/routing';
import { locales } from '@/constants/locales';

export const routing = defineRouting({
  locales: locales.variants,
  defaultLocale: locales.defaultLocale,
  localePrefix: 'always',
  localeCookie: false,
  localeDetection: false,
});
