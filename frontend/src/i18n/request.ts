import { getRequestConfig } from 'next-intl/server';
import { isLocale, locales } from '@/constants/locales';
import { notFound } from 'next/navigation';
import { getLocaleMessages } from './messages';
import { intlFormats } from './formatters';
import { getMessageFallback, onIntlError } from './errors';

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = (await requestLocale) || locales.defaultLocale;
  if (!isLocale(locale)) notFound();
  return {
    locale,
    messages: await getLocaleMessages(locale),
    timeZone: 'UTC',
    formats: intlFormats,
    onError: onIntlError,
    getMessageFallback,
  };
});
