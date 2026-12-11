import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider, useTranslations } from 'next-intl';
import { expect, test } from 'vitest';
import { ScopedMessagesProvider } from '@/components/providers/ScopedMessagesProvider';

function Probe() {
  const app = useTranslations('app');
  const route = useTranslations('route');
  return (
    <p>
      {app('shared')} / {route('own')}
    </p>
  );
}

test('route namespaces are added to the inherited catalog instead of replacing it', () => {
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ app: { shared: 'From layout' } }}
    >
      <ScopedMessagesProvider messages={{ route: { own: 'From route' } }}>
        <Probe />
      </ScopedMessagesProvider>
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('From layout / From route')).toBeVisible();
});
