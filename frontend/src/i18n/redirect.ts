import { locales } from '@/constants/locales';
import { PREFERENCES_KEY } from '@/lib/preferences/types';

// Self-contained: these functions are serialized into documents without a bundle.
type Browser = Pick<Window, 'location' | 'navigator' | 'localStorage'>;

/** The language in the address, else the saved one, the browser's, or the default. */
function visitorLanguage(
  browser: Browser,
  variants: readonly string[],
  defaultLocale: string,
  preferencesKey: string,
) {
  const prefix = new URL(browser.location.href).pathname.split('/')[1];
  if (variants.includes(prefix)) return prefix;
  let language = browser.navigator.language.toLowerCase().split('-')[0];
  if (!variants.includes(language)) language = defaultLocale;
  try {
    const stored = JSON.parse(
      browser.localStorage.getItem(preferencesKey) || 'null',
    );
    if (stored?.v === 1 && variants.includes(stored.language)) {
      language = stored.language;
    }
  } catch {}
  return language;
}

function redirectUnprefixedLocation(
  browser: Browser,
  variants: readonly string[],
  chooseLanguage: () => string,
) {
  const url = new URL(browser.location.href);
  if (variants.includes(url.pathname.split('/')[1])) return;
  url.pathname = `/${chooseLanguage()}${url.pathname}`;
  browser.location.replace(url.href);
}

/** A script expression for the visitor's language. */
export const visitorLanguageScript = `(${visitorLanguage.toString()})(window, ${JSON.stringify(locales.variants)}, ${JSON.stringify(locales.defaultLocale)}, ${JSON.stringify(PREFERENCES_KEY)})`;

export const localeRedirectScript = `(${redirectUnprefixedLocation.toString()})(window, ${JSON.stringify(locales.variants)}, () => ${visitorLanguageScript});`;
