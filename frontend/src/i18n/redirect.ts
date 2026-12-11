import { locales } from '@/constants/locales';
import { PREFERENCES_KEY } from '@/lib/preferences/types';

// Self-contained: the proxy serializes this function into the bare-address document.
function redirectUnprefixedLocation(
  browser: Pick<Window, 'location' | 'navigator' | 'localStorage'>,
  variants: readonly string[],
  defaultLocale: string,
  preferencesKey: string,
) {
  const url = new URL(browser.location.href);
  if (variants.includes(url.pathname.split('/')[1])) return;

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
  url.pathname = `/${language}${url.pathname}`;
  browser.location.replace(url.href);
}

export const localeRedirectScript = `(${redirectUnprefixedLocation.toString()})(window, ${JSON.stringify(locales.variants)}, ${JSON.stringify(locales.defaultLocale)}, ${JSON.stringify(PREFERENCES_KEY)});`;
