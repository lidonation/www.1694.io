import { afterEach, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { bech32 } from 'bech32';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { VoterOpenedByHandle } from '@/components/voters/VoterOpenedByHandle';
import { VoterHandleStatus } from '@/components/voters/VoterHandleStatus';

const params = vi.hoisted(() => ({ value: new URLSearchParams() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => params.value,
}));
const stake = (header: number) =>
  bech32.encode(
    'stake',
    bech32.toWords(Uint8Array.from([header, ...Array(28).fill(7)])),
    128,
  );
const wallet = stake(0xe1);
const script = stake(0xf1);
const ui = (node: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('with ADA Handles switched off, an old opened-by link shows nothing and asks nothing', async () => {
  vi.stubEnv('NEXT_PUBLIC_ADA_HANDLE_ENABLED', 'false');
  params.value = new URLSearchParams('handle=hopper');
  const fetch = vi.fn().mockResolvedValue(Response.json({ holder: wallet }));
  vi.stubGlobal('fetch', fetch);
  const { container } = ui(<VoterOpenedByHandle address={wallet} />);
  await new Promise((done) => setTimeout(done, 20));
  expect(container).toBeEmptyDOMElement();
  expect(fetch).not.toHaveBeenCalled();
});

test('the notice appears only once this address is confirmed as holder', async () => {
  params.value = new URLSearchParams('handle=hopper');
  const fetch = vi.fn().mockResolvedValue(Response.json({ holder: wallet }));
  vi.stubGlobal('fetch', fetch);
  ui(<VoterOpenedByHandle address={wallet} />);
  expect(await screen.findByText('Opened by ADA Handle')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent(
    'You opened $hopper. This address holds $hopper now.',
  );
  expect(String(fetch.mock.calls[0][0])).toMatch(/\/handles\/resolve\/hopper$/);
});

test('a script holder gets the warning instead', async () => {
  params.value = new URLSearchParams('handle=dao_treasury');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ holder: script })),
  );
  ui(<VoterOpenedByHandle address={script} />);
  expect(
    await screen.findByText(/is held by a script address/),
  ).toHaveTextContent('$dao_treasury is held by a script address.');
});

test.each([
  [
    'a forged parameter for another holder',
    'handle=hopper',
    wallet,
    stake(0xe0),
  ],
  ['an invalid name', 'handle=no%20way', wallet, wallet],
  ['no parameter', '', wallet, wallet],
])('%s shows nothing', async (_, query, holder, address) => {
  params.value = new URLSearchParams(query);
  const fetch = vi.fn().mockResolvedValue(Response.json({ holder }));
  vi.stubGlobal('fetch', fetch);
  const { container } = ui(<VoterOpenedByHandle address={address} />);
  await waitFor(() => expect(container).toBeEmptyDOMElement());
  if (query !== 'handle=hopper') expect(fetch).not.toHaveBeenCalled();
});

test('404 names the handle and recovers through DRep search', () => {
  ui(<VoterHandleStatus handle="nobody" status={404} />);
  expect(
    screen.getByRole('heading', {
      level: 1,
      name: 'No address holds this handle',
    }),
  ).toBeInTheDocument();
  expect(screen.getByText('No address holds $nobody.')).toHaveTextContent(
    'No address holds $nobody.',
  );
  expect(screen.getByRole('link', { name: 'Search DReps' })).toHaveAttribute(
    'href',
    expect.stringContaining('/dreps/list'),
  );
});

test('503 offers a retry, not a 404', () => {
  ui(<VoterHandleStatus handle="hopper" status={503} />);
  expect(
    screen.getByRole('heading', { name: 'Could not look up this handle' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});
