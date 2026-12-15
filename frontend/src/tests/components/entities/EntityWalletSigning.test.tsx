import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { EntityWalletSigning } from '@/components/entities/EntityWalletSigning';
import { addressHexToBech32 } from '@/lib/cardano/address';
import en from '../../../../messages/en.json';
import de from '../../../../messages/de.json';
import ja from '../../../../messages/ja.json';
import { expectNoAxeViolations } from '../ui/helpers';

const wallet = vi.hoisted(() => ({
  signData: vi.fn(),
  signTx: vi.fn(),
  submitTx: vi.fn(),
}));
vi.mock('@/auth/authService', () => ({
  authService: { getWalletApi: () => wallet },
}));
vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  CONFIGURED_NETWORK_ID: 1,
}));
const bytes = `e1${'a3'.repeat(28)}`;
const target = {
  action: `${'a'.repeat(64)}#0`,
  stakeAddress: addressHexToBech32(bytes),
  title: 'The governance action',
  id: 'gov_action1example',
};
const message = `1694.io: control of a stake address\nEntity: Kijani — ラボ\nStake address: ${target.stakeAddress}\nSign this only on 1694.io.`;
const dataHex = Buffer.from(message, 'utf8').toString('hex');
const signature = { signature: 'a1b2', key: 'c3d4' };
const reply = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
function view(
  locale: 'en' | 'de' | 'ja' = 'en',
  result?: { code: string } | number,
  overrides = {},
) {
  const challenge = {
    challengeId: '5d4058f2-4c54-4021-84d1-a002a347c962',
    stakeAddress: target.stakeAddress,
    networkId: 1,
    message,
    dataHex,
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    ...overrides,
  };
  const fetcher = vi.fn(async (url: string, init: RequestInit) =>
    String(url).endsWith('/challenge')
      ? reply(challenge)
      : typeof result === 'number'
        ? reply({}, result)
        : result
          ? reply(result, 401)
          : reply({
              id: '5d4058f2-4c54-4021-84d1-a002a347c963',
              stakeAddress: target.stakeAddress,
              action: { ref: target.action },
              method: JSON.parse(String(init.body)).method,
              state: 'linked',
              provedAt: new Date().toISOString(),
              sharedWithActions: 1,
            }),
  );
  vi.stubGlobal('fetch', fetcher);
  const close = vi.fn();
  const view = render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ en, de, ja }[locale]}
      timeZone="UTC"
    >
      <EntityWalletSigning
        slug="kijani-labs"
        target={target}
        onClose={close}
        onActivity={() => {}}
      />
    </NextIntlClientProvider>,
  );
  return { ...view, fetcher, close, challenge };
}
afterEach(() => {
  // Assert before clearing: clearAllMocks wipes the call history.
  expect(wallet.signTx).not.toHaveBeenCalled();
  expect(wallet.submitTx).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test.each(['en', 'de', 'ja'] as const)(
  'shows server bytes unchanged in %s, independently of localized copy',
  async (locale) => {
    view(locale);
    const text = await screen.findByText(/1694.io: control/);
    expect(text.textContent).toBe(message);
    expect(text).toHaveAttribute('translate', 'no');
    expect(screen.getAllByRole('status')).toHaveLength(1);
    await expectNoAxeViolations(document.body);
  },
);
test('asks the existing wallet to sign the target address and exact bytes, then displays the public row', async () => {
  let finish!: (value: typeof signature) => void;
  wallet.signData.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { fetcher, challenge } = view();
  fireEvent.click(await screen.findByRole('button', { name: 'Sign message' }));
  expect(screen.getByRole('status')).toHaveTextContent(
    'Waiting for your wallet',
  );
  expect(wallet.signData).toHaveBeenCalledWith(bytes, dataHex);
  expect(fetcher).toHaveBeenCalledTimes(1);
  finish(signature);
  await screen.findByText('Wallet linked.');
  expect(screen.getByRole('article')).toBeVisible();
  expect(JSON.parse(String(fetcher.mock.calls[1][1].body))).toEqual({
    action: target.action,
    challengeId: challenge.challengeId,
    signature: signature.signature,
    signatureKey: signature.key,
    method: 'signed_message',
  });
});
test('wallet refusal does not post a proof', async () => {
  wallet.signData.mockRejectedValueOnce({ code: 3 });
  const { fetcher } = view();
  fireEvent.click(await screen.findByRole('button', { name: 'Sign message' }));
  await screen.findByText('Cancelled in the wallet. Nothing was linked.');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test('cancelling while waiting discards the eventual wallet response', async () => {
  let finish!: (value: typeof signature) => void;
  wallet.signData.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { fetcher, close } = view();
  fireEvent.click(await screen.findByRole('button', { name: 'Sign message' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  finish(signature);
  await waitFor(() => expect(close).toHaveBeenCalledWith(true));
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test.each([
  ['another_address_signed', /did not match this address/],
  ['challenge_expired', /The message expired/],
] as const)(
  'offline proof maps %s to a specific outcome and offers a fresh challenge',
  async (code, outcome) => {
    const { fetcher } = view('en', { code });
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'My wallet cannot sign with the stake key',
      }),
    );
    expect(
      screen.getByText(
        'Sign with the stake key offline. No transaction is needed.',
      ),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Download the challenge' }),
    ).toBeVisible();
    fireEvent.input(
      screen.getByRole('textbox', { name: 'Paste signature JSON' }),
      {
        target: {
          value: JSON.stringify({
            COSE_Sign1_hex: signature.signature,
            COSE_Key_hex: signature.key,
          }),
        },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Verify signature' }));
    await screen.findByText(outcome);
    expect(wallet.signData).not.toHaveBeenCalled();
    expect(JSON.parse(String(fetcher.mock.calls[1][1].body))).toMatchObject({
      method: 'signed_message_offline',
      signatureKey: signature.key,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Get a new message' }));
    await screen.findByRole('button', { name: 'Sign message' });
    expect(fetcher).toHaveBeenCalledTimes(3);
  },
);
test('rejects a message whose display text differs from the payload before prompting the wallet', async () => {
  const { fetcher } = view('en', undefined, { dataHex: '4161' });
  await screen.findByText(/Could not get a signing message/);
  expect(screen.queryByRole('button', { name: 'Sign message' })).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test('a device clock running ahead of the server still gets the full signing window', async () => {
  const serverNow = Date.now();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(serverNow + 15 * 60_000);
  view('en', undefined, {
    issuedAt: new Date(serverNow).toISOString(),
    expiresAt: new Date(serverNow + 600_000).toISOString(),
  });
  expect(
    await screen.findByRole('button', { name: 'Sign message' }),
  ).toBeVisible();
  expect(screen.getByText(/expires in 10 minutes/)).toBeVisible();
  vi.setSystemTime(serverNow + 26 * 60_000);
  wallet.signData.mockResolvedValueOnce(signature);
  fireEvent.click(screen.getByRole('button', { name: 'Sign message' }));
  await screen.findByText('The message expired. Nothing was linked.');
  expect(wallet.signData).not.toHaveBeenCalled();
});
test('the expiry copy follows the server window, not a fixed ten minutes', async () => {
  const now = Date.now();
  view('en', undefined, {
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 5 * 60_000).toISOString(),
  });
  expect(await screen.findByText(/expires in 5 minutes/)).toBeVisible();
});
test('an unreadable offline signature file says so and posts nothing', async () => {
  const { fetcher } = view();
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'My wallet cannot sign with the stake key',
    }),
  );
  fireEvent.change(document.querySelector('input[type=file]')!, {
    target: { files: [{ size: 10, text: async () => 'not json' }] },
  });
  await screen.findByText(
    'This is not a valid signature JSON file. Nothing was linked.',
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole('button', { name: 'Download the challenge' }),
  ).toBeVisible();
});
test.each([
  ['an already used challenge', { code: 'challenge_used' }],
  ['a server failure', 500],
] as const)(
  '%s leaves the result unconfirmed rather than claiming a link',
  async (_label, result) => {
    wallet.signData.mockResolvedValueOnce(signature);
    const { close } = view('en', result);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign message' }),
    );
    await screen.findByText(
      'Could not confirm the result. Check Linked wallets before trying again.',
    );
    expect(screen.queryByRole('article')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(close).toHaveBeenCalledWith(false);
  },
);
