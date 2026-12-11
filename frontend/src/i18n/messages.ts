import type { Locale } from '@/constants/locales';
import { warnOnce } from './errors';

export type MessageTree = { [key: string]: string | MessageTree };

const catalogs = {
  en: () => import('../../messages/en.json'),
  de: () => import('../../messages/de.json'),
  ja: () => import('../../messages/ja.json'),
  sw: () => import('../../messages/sw.json'),
  zh: () => import('../../messages/zh.json'),
  vi: () => import('../../messages/vi.json'),
};

export function mergeMessages(
  english: MessageTree,
  translated: MessageTree,
  locale: string,
  prefix = '',
): MessageTree {
  return Object.fromEntries(
    Object.entries(english).map(([key, source]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      const candidate = translated[key];
      if (typeof source !== 'string') {
        return [
          key,
          mergeMessages(
            source,
            typeof candidate === 'object' && candidate !== null
              ? candidate
              : {},
            locale,
            path,
          ),
        ];
      }
      if (typeof candidate === 'string' && candidate.trim())
        return [key, candidate];
      warnOnce(
        `${locale}:${path}`,
        `Missing ${locale} message: ${path}; using English.`,
      );
      return [key, source];
    }),
  );
}

export async function getLocaleMessages(locale: Locale): Promise<MessageTree> {
  const [english, translated] = await Promise.all([
    catalogs.en(),
    catalogs[locale](),
  ]);
  return mergeMessages(english.default, translated.default, locale);
}
