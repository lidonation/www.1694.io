'use client';

import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { intlFormats } from '@/i18n/formatters';
import { getMessageFallback, onIntlError } from '@/i18n/errors';

export function IntlProvider(
  props: ComponentProps<typeof NextIntlClientProvider>,
) {
  return (
    <NextIntlClientProvider
      formats={intlFormats}
      timeZone="UTC"
      {...props}
      onError={onIntlError}
      getMessageFallback={getMessageFallback}
    />
  );
}
