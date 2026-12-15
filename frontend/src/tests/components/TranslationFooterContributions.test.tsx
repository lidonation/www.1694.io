import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import Footer from '@/components/atoms/Footer';
import messages from '../../../messages/en.json';

vi.mock('@/navigation', () => ({ Link: 'a' }));
const counts = { de: 0, ja: 0, sw: 0, zh: 2, vi: 1 };
const metrics = {
  state: 'available',
  counts,
  observedAt: '2026-12-15T10:00:00.000Z',
};
const endpoint = '/translation-volunteers';

function renderFooter() {
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <Footer showTranslationVolunteers />
    </NextIntlClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

test('shows six enabled languages, an independent metrics failure, and confirmed counts on retry', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ state: 'unavailable' }))
    .mockResolvedValueOnce(Response.json(metrics));
  vi.stubGlobal('fetch', fetcher);
  renderFooter();
  const footer = screen.getByRole('contentinfo');
  expect(within(footer).getByText('6')).toBeVisible();
  expect(
    within(footer).getByText('English is the source language.'),
  ).toBeVisible();
  expect(await within(footer).findAllByText('Unavailable')).toHaveLength(5);
  fireEvent.click(
    within(footer).getByRole('button', { name: 'Retry: AI translations' }),
  );
  expect(await within(footer).findAllByText('0')).toHaveLength(3);
  expect(within(footer).getByText('2')).toBeVisible();
  expect(fetcher).toHaveBeenLastCalledWith(
    `${endpoint}/metrics`,
    expect.objectContaining({ credentials: 'omit' }),
  );
});

test('preserves both fields on an outage, sends only signup fields, and confirms without granting access', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(metrics))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ received: true }, { status: 202 }));
  vi.stubGlobal('fetch', fetcher);
  renderFooter();
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign up to verify AI translations' }),
  );
  const dialog = within(
    await screen.findByRole('dialog', {
      name: 'Sign up to verify AI translations',
    }),
  );
  expect(
    dialog.getByRole('link', { name: 'Create a Weblate account' }),
  ).toHaveAttribute('href', 'https://translate.2lovelaces.com/');
  expect(dialog.getAllByRole('radio')).toHaveLength(5);
  const username = dialog.getByRole('textbox', { name: 'Weblate username' });
  const chinese = dialog.getByRole('radio', { name: 'Chinese (Simplified)' });
  fireEvent.change(username, { target: { value: 'speaker' } });
  fireEvent.click(chinese);
  fireEvent.click(dialog.getByRole('button', { name: 'Send request' }));
  const retry = await dialog.findByRole('button', { name: 'Retry signup' });
  expect(username).toHaveValue('speaker');
  expect(chinese).toBeChecked();
  expect(
    dialog.getByText('We could not confirm receipt.', { exact: false }),
  ).toBeVisible();
  fireEvent.click(retry);
  const confirmation = await dialog.findByText('Request received.', {
    exact: false,
  });
  expect(confirmation).toHaveTextContent(
    'This does not grant reviewer access.',
  );
  expect(confirmation).toHaveFocus();
  expect(dialog.queryByRole('textbox')).not.toBeInTheDocument();
  const payload = {
    method: 'POST',
    credentials: 'omit',
    body: JSON.stringify({ username: 'speaker', locale: 'zh' }),
  };
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher).toHaveBeenNthCalledWith(
    2,
    endpoint,
    expect.objectContaining(payload),
  );
  expect(fetcher).toHaveBeenNthCalledWith(
    3,
    endpoint,
    expect.objectContaining(payload),
  );
});
