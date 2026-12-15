import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { FeedbackUpdates } from '@/components/layout/FeedbackUpdates';
import messages from '../../../messages/en.json';

const token = 'a'.repeat(64);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

test.each([
  [
    'confirm',
    'Confirm email updates',
    'Email confirmed. You can now receive status updates.',
  ],
  ['stop', 'Stop email updates', 'Email updates have been stopped.'],
])(
  'clears the fragment and requires explicit action to %s',
  async (action, label, copy) => {
    window.history.replaceState(
      null,
      '',
      `/en/feedback/updates#action=${action}&token=${token}`,
    );
    const fetcher = vi.fn(async () =>
      action === 'stop'
        ? new Response(null, { status: 204 })
        : Response.json({ confirmed: true }),
    );
    vi.stubGlobal('fetch', fetcher);
    render(
      <NextIntlClientProvider messages={messages} locale="en" timeZone="UTC">
        <FeedbackUpdates />
      </NextIntlClientProvider>,
    );
    const button = await screen.findByRole('button', { name: label });
    expect(window.location.hash).toBe('');
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByText(copy)).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(new RegExp(`/mail/${action}$`)),
      expect.objectContaining({
        method: 'POST',
        credentials: 'omit',
        body: JSON.stringify({ token }),
      }),
    );
  },
);
