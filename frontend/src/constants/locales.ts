export const locales = {
  variants: ['en', 'de', 'ja', 'sw', 'zh', 'vi'],
  defaultLocale: 'en',
} as const;

export type Locale = (typeof locales.variants)[number];

export function isLocale(value: unknown): value is Locale {
  return locales.variants.some((locale) => locale === value);
}
