import type { IntlError } from 'next-intl';
import english from '../../messages/en.json';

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
  return english.common.messageUnavailable;
}
