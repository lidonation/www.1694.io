import type { IntlError } from 'next-intl';

/**
 * Copy of `common.messageUnavailable` in messages/en.json. Importing the
 * catalogue here would ship every English message to the browser.
 */
export const messageUnavailable = 'This text is unavailable.';

const warned = new Set<string>();

export function warnOnce(key: string, message: string) {
  if (process.env.NODE_ENV !== 'development' || warned.has(key)) return;
  warned.add(key);
  console.warn(message);
}

export function onIntlError(error: IntlError) {
  warnOnce(error.message, error.message);
}

export function getMessageFallback() {
  return messageUnavailable;
}
