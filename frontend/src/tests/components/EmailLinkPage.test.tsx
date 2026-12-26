import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { EmailLinkPage } from '@/components/notifications/EmailLinkPage';
import { expectNoAxeViolations } from './ui/helpers';
import messages from '../../../messages/en.json';

const confirmToken = 'a'.repeat(64);
const stopToken = `0f8a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b.${'b'.repeat(64)}`;

function open(action: string, token: string) {
  window.history.replaceState(
    null,
    '',
    `/en/notifications/email#${new URLSearchParams({ action, token })}`,
  );
  return render(
    <NextIntlClientProvider messages={messages} locale="en" timeZone="UTC">
      <EmailLinkPage />
    </NextIntlClientProvider>,
  );
}
const answer = (body: object, status = 200) => {
  const fetcher = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

test.each([
  [
    'confirm',
    confirmToken,
    'Confirm',
    'confirm',
    'confirmed',
    'Email confirmed',
  ],
  [
    'stop',
    stopToken,
    'Unsubscribe',
    'unsubscribe',
    'unsubscribed',
    'You are unsubscribed',
  ],
])(
  'opening a %s link changes nothing until the button is pressed',
  async (action, token, label, path, result, text) => {
    const fetcher = answer({ [result]: true });
    const { container } = open(action, token);
    const button = await screen.findByRole('button', { name: label });
    expect(window.location.hash).toBe('');
    expect(fetcher).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
    fireEvent.click(button);
    expect(await screen.findByText(new RegExp(text))).toBeVisible();
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(new RegExp(`/notification-email/${path}$`)),
      expect.objectContaining({
        method: 'POST',
        credentials: 'omit',
        body: JSON.stringify({ token }),
      }),
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Notification settings' }),
    ).toBeVisible();
  },
);

test.each([
  ['confirm', stopToken],
  ['stop', confirmToken],
  ['other', confirmToken],
])('a %s link that is cut short sends nothing', async (action, token) => {
  const fetcher = answer({});
  open(action, token);
  expect(await screen.findByText(/This link expired/)).toBeVisible();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(fetcher).not.toHaveBeenCalled();
});

test('a used link says so, and an outage can be tried again', async () => {
  answer({}, 503);
  open('confirm', confirmToken);
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }));
  expect(await screen.findByText(/We could not reach 1694.io/)).toBeVisible();
  answer({ confirmed: false });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(await screen.findByText(/This link expired/)).toBeVisible();
});
