import { render, screen } from '@testing-library/react';
import { useTranslations } from 'next-intl';
import { expect, test } from 'vitest';
import { IntlProvider } from '@/components/providers/IntlProvider';
import { ScopedMessagesProvider } from '@/components/providers/ScopedMessagesProvider';
import { getLocaleMessages } from '@/i18n/messages';
import { pickClientMessages, shellNamespaces } from '@/i18n/clientMessages';

function ClientLabels() {
  const system = useTranslations('system');
  const learn = useTranslations('learn.aboutDreps');
  return (
    <p>
      {system('loadingPage')} — {learn('title')}
    </p>
  );
}

test('ships only selected namespaces without changing their nested ICU messages', async () => {
  const catalog = await getLocaleMessages('de');
  const shell = pickClientMessages(catalog, shellNamespaces);
  expect(shell).toHaveProperty('shell');
  expect(shell).toHaveProperty('walletMenu');
  expect(shell).toHaveProperty('system');
  expect(shell).not.toHaveProperty('analytics');
  expect(shell).not.toHaveProperty('learn');
  const route = pickClientMessages(catalog, ['learn']);
  expect(route).toEqual({ learn: catalog.learn });
  expect(
    Buffer.byteLength(JSON.stringify({ ...shell, ...route })),
  ).toBeLessThan(Buffer.byteLength(JSON.stringify(catalog)) / 2);
});

test('uses both inherited chrome and route messages in the active locale', async () => {
  const catalog = await getLocaleMessages('de');
  const shell = pickClientMessages(catalog, shellNamespaces);
  const route = pickClientMessages(catalog, ['learn']);
  render(
    <IntlProvider locale="de" messages={shell}>
      <ScopedMessagesProvider messages={route}>
        <ClientLabels />
      </ScopedMessagesProvider>
    </IntlProvider>,
  );
  expect(
    screen.getByText('Seite wird geladen… — Über DReps'),
  ).toBeInTheDocument();
});
