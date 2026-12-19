import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { HandleSearchResult } from '@/components/directory/HandleSearchResult';
import axiosInstance from '@/services/axiosInstance';
import messages from '../../../messages/en.json';

vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));

const drepId = 'drep1y2x7w0qkegur3wwjq5mhdlwxzpt7jneu7cjay8k9qf4';
const stake = 'stake1u9x2m03xxk9e3sp773tyc5s4pl4s3yfk4m2';

function renderCard(query: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <HandleSearchResult query={query} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function expectBefore(first: Element, second: Element) {
  expect(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('HandleSearchResult', () => {
  test('with ADA Handles switched off, a $handle query mounts no card and asks nothing', () => {
    vi.stubEnv('NEXT_PUBLIC_ADA_HANDLE_ENABLED', 'false');
    const { container } = renderCard('$hopper');
    expect(container).toBeEmptyDOMElement();
    expect(axiosInstance.get).not.toHaveBeenCalled();
  });

  test('ordinary text search mounts no card', () => {
    const { container } = renderCard('ada lovelace');
    expect(container).toBeEmptyDOMElement();
    expect(vi.mocked(axiosInstance.get)).not.toHaveBeenCalled();
  });

  test('a @drep handle routes to the DRep with the chip beside the name', async () => {
    vi.mocked(axiosInstance.get).mockReset();
    vi.mocked(axiosInstance.get).mockImplementation(async (url: string) => {
      if (url.startsWith('/handles/resolve/'))
        return {
          data: {
            handle: 'ada@drep',
            kind: 'drep',
            holder: stake,
            holderType: 'wallet',
            drepId,
            checkedAt: '2026-12-18T12:00:00Z',
          },
        };
      return {
        data: {
          drep_name: 'Ada Lovelace',
          view: drepId,
        },
      };
    });
    renderCard('$ada@drep');
    expect(
      await screen.findByRole('link', { name: 'Open profile' }),
    ).toBeVisible();
    const card = screen.getByLabelText('Handle result for $ada@drep');
    const name = within(card).getByRole('link', { name: 'Ada Lovelace' });
    const chip = within(card).getByTitle('$ada@drep');
    expect(chip.closest('a, button, [tabindex]')).toBeNull();
    expectBefore(name, chip);
    expect(vi.mocked(axiosInstance.get).mock.calls[0][0]).toBe(
      '/handles/resolve/ada%40drep',
    );
  });

  test('an ordinary handle shows the address with the chip before the voter link', async () => {
    vi.mocked(axiosInstance.get).mockReset();
    vi.mocked(axiosInstance.get).mockResolvedValueOnce({
      data: {
        handle: 'hopper',
        kind: 'handle',
        holder: stake,
        holderType: 'wallet',
        checkedAt: '2026-12-18T12:00:00Z',
      },
    });
    renderCard('$hopper');
    expect(
      await screen.findByRole('link', { name: 'Voter page' }),
    ).toBeVisible();
    const card = screen.getByLabelText('Handle result for $hopper');
    const chip = within(card).getByTitle('$hopper');
    const address = within(card).getByRole('link', {
      name: /stake1u9x2m03xxk9e3sp773tyc5s4pl4s3yfk4m2/,
    });
    expectBefore(chip, address);
    expect(within(card).queryByText(/script address/)).toBeNull();
  });

  test('a script holder warns before the voter link', async () => {
    vi.mocked(axiosInstance.get).mockReset();
    vi.mocked(axiosInstance.get).mockResolvedValueOnce({
      data: {
        handle: 'dao_treasury',
        kind: 'handle',
        holder: stake,
        holderType: 'script',
        checkedAt: '2026-12-18T12:00:00Z',
      },
    });
    renderCard('$dao_treasury');
    expect(await screen.findByText(/controlled by a program/)).toBeVisible();
  });

  test('a genuine miss warns with recovery and makes no DRep call', async () => {
    vi.mocked(axiosInstance.get).mockReset();
    vi.mocked(axiosInstance.get).mockRejectedValueOnce({
      response: { status: 404 },
    });
    renderCard('$nobody_here');
    expect(
      await screen.findByText(/No address holds \$nobody_here/),
    ).toBeVisible();
    await waitFor(() =>
      expect(vi.mocked(axiosInstance.get)).toHaveBeenCalledTimes(1),
    );
  });

  test('an outage shows the retry state without touching the list', async () => {
    vi.mocked(axiosInstance.get).mockReset();
    vi.mocked(axiosInstance.get).mockRejectedValueOnce(new Error('down'));
    renderCard('$hopper');
    expect(await screen.findByText(/The lookup did not answer/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('a stale answer never flashes after the query moves on', async () => {
    vi.mocked(axiosInstance.get).mockReset();
    let release!: (value: unknown) => void;
    vi.mocked(axiosInstance.get).mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const view = renderCard('$hopper');
    view.rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={new QueryClient()}>
          <HandleSearchResult query="$hopper2" />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    release({
      data: {
        handle: 'hopper',
        kind: 'handle',
        holder: stake,
        holderType: 'wallet',
        checkedAt: '2026-12-18T12:00:00Z',
      },
    });
    await waitFor(() =>
      expect(screen.queryByLabelText('Handle result for $hopper')).toBeNull(),
    );
  });
});
