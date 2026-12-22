import de from './messages/de.json';
import en from './messages/en.json';
import ja from './messages/ja.json';
import sw from './messages/sw.json';
import vi from './messages/vi.json';
import zh from './messages/zh.json';
import { OG_DEFAULT_LOCALE, type OgLocale } from './queue';

export type OgMessageKey = keyof typeof en;
export type OgMessages = Record<OgMessageKey, string>;
export const OG_MESSAGES: Record<OgLocale, OgMessages> = {
  en,
  de,
  ja,
  sw,
  zh,
  vi,
};

export type OgText = (
  key: OgMessageKey,
  values?: Record<string, string | number>,
) => string;

/** The words drawn on an image in one language, with `{name}` values filled in. */
export function ogText(locale: OgLocale = OG_DEFAULT_LOCALE): OgText {
  const messages = OG_MESSAGES[locale];
  return (key, values = {}) =>
    messages[key].replace(/\{(\w+)\}/g, (slot, name: string) =>
      name in values ? String(values[name]) : slot,
    );
}

/** Narrows a key built from source data; false for a value added later. */
export const isOgMessageKey = (key: string): key is OgMessageKey =>
  Object.hasOwn(en, key);

/** The threshold bar's own words. */
export const voteLabels = (t: OgText) => ({
  yes: t('vote.yes'),
  needs: t('vote.needs'),
  doesNotVote: t('vote.doesNotVote'),
});
