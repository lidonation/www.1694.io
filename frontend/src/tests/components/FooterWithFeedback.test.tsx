import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { FooterWithFeedback } from '@/components/layout/FooterWithFeedback';
import messages from '../../../messages/en.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en',
  useRouter: () => ({ prefetch: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const checked = '2026-12-15T10:00:00.000Z';
const counts = { total: 4, open: 3, closed: 1, bug: 2, feature: 2 };
const metrics = { state: 'available', counts, observedAt: checked };
const receipt = {
  state: 'confirmed',
  iid: 42,
  url: 'https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/42',
};
const action = 'Report an issue or request a feature';
const mockFetch = (
  handle: (path: string, init?: RequestInit) => Response | Promise<Response>,
) => {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.split('/footer/community-feedback')[1];
    return path === undefined
      ? Response.json({ state: 'unavailable' })
      : handle(path, init);
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider messages={messages} locale="en" timeZone="UTC">
        <FooterWithFeedback />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return fetcher;
};

async function openForm() {
  fireEvent.click(await screen.findByRole('button', { name: action }));
  return within(screen.getByRole('dialog', { name: action }));
}
function enterText(dialog: ReturnType<typeof within>) {
  fireEvent.click(dialog.getByRole('radio', { name: 'Feature request' }));
  fireEvent.change(dialog.getByRole('textbox', { name: 'Title' }), {
    target: { value: 'Improve keyboard navigation' },
  });
  fireEvent.change(dialog.getByRole('textbox', { name: 'Description' }), {
    target: { value: 'Please add a shortcut.' },
  });
}

test.each(['disabled', 'offline'] as const)(
  'keeps three cards when feedback is %s and restores the form on retry',
  async (state) => {
    let recover = false;
    const writes = vi.fn();
    mockFetch((path) => {
      if (path !== '/metrics') return writes();
      if (recover) return Response.json(metrics);
      return state === 'disabled'
        ? Response.json({ state: 'disabled' })
        : new Response(null, { status: 503 });
    });

    const row = within(screen.getByRole('region', { name: 'Get involved' }));
    expect(
      row.getAllByRole('heading', { level: 3 }).map((node) => node.textContent),
    ).toEqual(['AI translations', 'Sponsorship wallet', 'Community feedback']);
    const retry = await row.findByRole('button', {
      name: 'Retry: Community feedback',
    });
    const dialog = await openForm();
    expect(dialog.getByRole('status')).toHaveTextContent('Unavailable');
    expect(dialog.queryByRole('textbox')).not.toBeInTheDocument();
    expect(
      dialog.queryByRole('button', { name: 'Submit feedback' }),
    ).not.toBeInTheDocument();
    expect(writes).not.toHaveBeenCalled();

    fireEvent.click(dialog.getByRole('button', { name: /close/i }));
    recover = true;
    fireEvent.click(retry);
    await row.findByRole('button', { name: 'Refresh: Community feedback' });
    expect(
      (await openForm()).getByRole('textbox', { name: 'Title' }),
    ).toBeVisible();
  },
);

test('shows both breakdowns, keeps rejected input, and only links the confirmed receipt', async () => {
  const send = vi
    .fn()
    .mockReturnValueOnce(Response.json({ state: 'retryable' }))
    .mockReturnValueOnce(Response.json(receipt));
  mockFetch((path, init) =>
    path === '/metrics' ? Response.json(metrics) : send(init),
  );
  const dialog = await openForm();
  await dialog.findByRole('textbox', { name: 'Title' });
  expect(screen.getByText('Submissions · All time')).toBeInTheDocument();
  expect(screen.getByText('By status')).toBeInTheDocument();
  expect(screen.getByText('By type')).toBeInTheDocument();
  expect(dialog.getByText(/will be public on GitLab/)).toBeVisible();
  expect(
    dialog.queryByRole('textbox', { name: /email/i }),
  ).not.toBeInTheDocument();
  enterText(dialog);
  const submit = dialog.getByRole('button', { name: 'Submit feedback' });
  fireEvent.click(submit);
  fireEvent.click(submit);
  const alert = await dialog.findByRole('alert');
  expect(alert).toHaveFocus();
  expect(send).toHaveBeenCalledOnce();
  expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue(
    'Improve keyboard navigation',
  );
  expect(
    dialog.queryByRole('link', { name: /View issue/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole('button', { name: 'Retry submission' }));
  expect(
    await dialog.findByRole('link', { name: 'View issue #42' }),
  ).toHaveAttribute('href', receipt.url);
  const initial = send.mock.calls[0][0] as RequestInit;
  const retry = send.mock.calls[1][0] as RequestInit;
  expect(initial.credentials).toBe('omit');
  expect(initial.body).toBe(retry.body);
  expect(JSON.parse(String(initial.body))).toEqual({
    receiptId: expect.any(String),
    kind: 'feature',
    title: 'Improve keyboard navigation',
    details: 'Please add a shortcut.',
  });
});

test('requests private follow-up separately from the public report and resends by capability', async () => {
  const send = vi.fn();
  const resend = vi.fn();
  mockFetch((path, init) => {
    if (path === '/metrics')
      return Response.json({ ...metrics, followUpEnabled: true });
    if (path === '/mail/resend') {
      resend(JSON.parse(String(init?.body)));
      return new Response(null, { status: 204 });
    }
    send(JSON.parse(String(init?.body)));
    return Response.json(receipt);
  });
  const dialog = await openForm();
  await dialog.findByRole('textbox', { name: 'Title' });
  enterText(dialog);
  fireEvent.change(
    dialog.getByRole('textbox', { name: 'Email for updates (optional)' }),
    { target: { value: 'private@example.test' } },
  );
  fireEvent.click(dialog.getByRole('button', { name: 'Submit feedback' }));
  expect(
    await dialog.findByRole('link', { name: 'View issue #42' }),
  ).toBeVisible();
  expect(send).toHaveBeenCalledExactlyOnceWith({
    receiptId: expect.any(String),
    kind: 'feature',
    title: 'Improve keyboard navigation',
    details: 'Please add a shortcut.',
    followUp: { email: 'private@example.test', resendKey: expect.any(String) },
  });
  fireEvent.click(
    dialog.getByRole('button', { name: 'Resend verification link' }),
  );
  expect(
    await dialog.findByText(
      'If a new link can be sent, it will arrive shortly.',
    ),
  ).toBeVisible();
  expect(resend).toHaveBeenCalledExactlyOnceWith({
    receiptId: send.mock.calls[0][0].receiptId,
    resendKey: send.mock.calls[0][0].followUp.resendKey,
  });
});

test('checks an ambiguous attempt by original receipt without sending a second creation request', async () => {
  const writes = vi.fn();
  const status = vi.fn();
  mockFetch((path, init) => {
    if (path === '/metrics') return Response.json({ state: 'unavailable' });
    if (path === '/status') {
      status(init?.body);
      return Response.json(receipt);
    }
    writes(init?.body);
    throw new Error('browser did not receive a response');
  });
  const dialog = await openForm();
  await dialog.findByRole('textbox', { name: 'Title' });
  enterText(dialog);
  fireEvent.click(dialog.getByRole('button', { name: 'Submit feedback' }));
  expect(
    await dialog.findByText(
      'We’re checking whether your feedback was received.',
    ),
  ).toBeVisible();
  expect(
    dialog.queryByRole('button', { name: /submit|retry/i }),
  ).not.toBeInTheDocument();
  expect(
    await dialog.findByRole(
      'link',
      { name: 'View issue #42' },
      { timeout: 3500 },
    ),
  ).toBeVisible();
  expect(writes).toHaveBeenCalledOnce();
  expect(status).toHaveBeenCalledExactlyOnceWith(
    JSON.stringify({
      receiptId: JSON.parse(String(writes.mock.calls[0][0])).receiptId,
    }),
  );
});
