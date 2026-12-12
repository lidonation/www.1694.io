import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import en from '../../../messages/en.json';
import { NameDonationDialog } from '@/components/analytics/NameDonationDialog';
import type {
  TreasuryAnalytics,
  TreasuryDonation,
} from '@/components/analytics/treasury.types';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { addressBech32ToHex } from '@/lib/cardano/address';
import {
  getDonorNameChoices,
  getMyDonations,
  proveDonorName,
  requestDonorChallenge,
  type DonorChallenge,
  type DonorNameChoice,
  type MyDonation,
} from '@/services/requests/donorNames';
import { expectNoAxeViolations } from './ui/helpers';

vi.mock('@/context/authContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/context/globalContext', () => ({ useWallet: vi.fn() }));
vi.mock('@/services/requests/donorNames', async (original) => ({
  ...(await original<typeof import('@/services/requests/donorNames')>()),
  getDonorNameChoices: vi.fn(),
  getMyDonations: vi.fn(),
  requestDonorChallenge: vi.fn(),
  proveDonorName: vi.fn(),
}));

const stake =
  'stake_test1urtptgmm7aklz77xgjeydw9sgz8xa55mjy5a75df3e7dvsg87j9th';
const tx = (n: number) => `${n}`.repeat(64).slice(0, 64);
const row: TreasuryDonation = {
  reference: tx(1),
  transaction: tx(1),
  kind: 'donation',
  amount: '2400000000',
  epoch: 659,
  occurredAt: '2026-10-03T10:00:00Z',
  depositKind: null,
  wallets: [
    {
      address: 'addr_test1qwzmxr'.padEnd(100, 'x') + '23nq5',
      additionalAddressCount: 0,
      stakeAddress: stake,
      name: null,
      cannotCarryName: null,
    },
  ],
} as unknown as TreasuryDonation;
const kijani: DonorNameChoice = {
  source: { entityId: 'ent_7q4km2xd' },
  name: 'Kijani Labs',
  id: 'ent_7q4km2xd',
  href: '/cardano-treasury-funded-entities/kijani-labs',
};
const ada: DonorNameChoice = {
  source: { drepProfileId: 7 },
  name: 'Ada Lovelace',
  id: 'drep1ada',
  href: '/dreps/drep1ada',
};
const mine: MyDonation[] = [
  {
    reference: tx(1),
    transaction: tx(1),
    amount: '2400000000',
    date: '2026-10-03T10:00:00Z',
    epoch: 659,
    otherWallets: 0,
    state: 'no_name',
    name: null,
    provedAt: null,
    method: null,
  },
  {
    reference: tx(2),
    transaction: tx(2),
    amount: '9000000000',
    date: '2026-06-30T10:00:00Z',
    epoch: 640,
    otherWallets: 2,
    state: 'no_name',
    name: null,
    provedAt: null,
    method: null,
  },
  {
    reference: tx(3),
    transaction: tx(3),
    amount: '75000000000',
    date: '2026-05-26T10:00:00Z',
    epoch: 633,
    otherWallets: 0,
    state: 'named',
    name: ada,
    method: 'signed_message',
    provedAt: '2026-10-24T10:00:00Z',
  },
];
const message =
  '1694.io: control of a wallet that paid a treasury donation\nSite: https://preview.1694.io\nNetwork: Cardano preview\nName: Kijani Labs (ent_7q4km2xd)\nDonation: ' +
  tx(1) +
  `\nStake address: ${stake}\nNonce: 03b015cf01b7d1ba67e96d027b668c00\nIssued: 2026-12-03T09:20:00Z\nExpires: 2026-12-03T09:30:00Z\nSign this only on 1694.io.`;
const challenge: DonorChallenge = {
  challengeId: '6f1c1e57-0d7a-4c1b-9a51-0d1c0f6e2a10',
  stakeAddress: stake,
  networkId: 0,
  message,
  dataHex: Buffer.from(message, 'utf8').toString('hex'),
  issuedAt: '2026-12-03T09:20:00Z',
  expiresAt: '2026-12-03T09:30:00Z',
  replacements: [],
};
const coseKey = `a4010103272006215820${'0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20'}`;

const otherKey = `a4010103272006215820${'2122232425262728292a2b2c2d2e2f303132333435363738393a3b3c3d3e3f40'}`;

let signData: ReturnType<typeof vi.fn>;
const signTx = vi.fn();
const submitTx = vi.fn();
let requestSignIn: ReturnType<typeof vi.fn<(intent?: unknown) => void>>;
let disconnectWallet: ReturnType<typeof vi.fn>;
let client: QueryClient;
let onClose: ReturnType<typeof vi.fn<() => void>>;

function auth(signedIn = true, extra: object = {}) {
  vi.mocked(useAuth).mockReturnValue({
    isAuthenticated: signedIn,
    accountInfo: signedIn
      ? { stakeKeyBech32: stake, addressBech32: 'addr_test1session' }
      : null,
    walletApi: { signData, signTx, submitTx },
    requestSignIn,
    ...extra,
  } as unknown as ReturnType<typeof useAuth>);
}
function open(target = row) {
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <NameDonationDialog row={target} onClose={onClose} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const dialog = () => screen.getByRole('dialog');
const title = (name: string | RegExp) =>
  screen.findByRole('heading', { level: 2, name });
async function toSign() {
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await title('Prove you control this wallet');
}

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  signData = vi.fn().mockResolvedValue({ signature: '84aa', key: coseKey });
  requestSignIn = vi.fn();
  disconnectWallet = vi.fn().mockResolvedValue(undefined);
  onClose = vi.fn();
  vi.mocked(useWallet).mockReturnValue({
    disconnectWallet,
  } as unknown as ReturnType<typeof useWallet>);
  vi.mocked(getDonorNameChoices).mockResolvedValue([kijani, ada]);
  vi.mocked(getMyDonations).mockResolvedValue(mine);
  vi.mocked(requestDonorChallenge).mockResolvedValue(challenge);
  vi.mocked(proveDonorName).mockResolvedValue({
    donations: [tx(1)],
    provedAt: '2026-12-03T09:21:00Z',
  });
  auth();
});
afterEach(() => {
  // No path from these dialogs asks for a transaction.
  expect(signTx).not.toHaveBeenCalled();
  expect(submitTx).not.toHaveBeenCalled();
  vi.clearAllMocks();
});

const refusal = (code: string, status = 401) =>
  Object.assign(new Error(code), {
    response: { status, data: { code, message: code } },
  });

describe('entry', () => {
  test('signed out: sign in first, then the sign-in of spec 04 resumes this donation', async () => {
    auth(false);
    open();
    await title('Sign in to add your name');
    expect(dialog()).toHaveTextContent(
      '11111111…111111 · ₳ 2,400 · October 3, 2026',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onClose).toHaveBeenCalled();
    expect(requestSignIn).toHaveBeenCalledWith({
      kind: 'name-donation',
      reference: row.reference,
    });
    expect(getMyDonations).not.toHaveBeenCalled();
  });
  test('a wallet that did not pay: both addresses, and Sign out / switch wallet', async () => {
    vi.mocked(getMyDonations).mockResolvedValue(mine.slice(1));
    open();
    await title('This wallet did not pay this donation');
    expect(dialog()).toHaveTextContent('Nothing was changed.');
    expect(dialog()).toHaveTextContent('You are signed in as');
    expect(dialog()).toHaveTextContent('addr_test1qw…23nq5');
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign out / switch wallet' }),
    );
    await waitFor(() =>
      expect(requestSignIn).toHaveBeenCalledWith({
        kind: 'name-donation',
        reference: row.reference,
      }),
    );
    expect(disconnectWallet.mock.invocationCallOrder[0]).toBeLessThan(
      requestSignIn.mock.invocationCallOrder[0],
    );
  });
  test.each([
    [null, false],
    ['drep_test1me', true],
  ])(
    'no name to add yet, DRep %s: the two ways to get one',
    async (drep, claim) => {
      vi.mocked(getDonorNameChoices).mockResolvedValue([]);
      auth(true, {
        accountInfo: {
          stakeKeyBech32: stake,
          dRepInfo: { isDRep: Boolean(drep), dRepId: null, dRepIdBech32: drep },
        },
      });
      open();
      await title('You have no name to add yet');
      expect(
        screen.getByRole('link', { name: 'Find your entity' }),
      ).toBeVisible();
      const claimButton = screen.queryByRole('button', {
        name: 'Claim a DRep profile',
      });
      expect(Boolean(claimButton)).toBe(claim);
      if (claimButton) {
        fireEvent.click(claimButton);
        expect(requestSignIn).toHaveBeenCalledWith({
          kind: 'claim',
          drepId: drep,
        });
      }
    },
  );
});

describe('choose the name and the donations', () => {
  test('names as a radio group, donations with transaction/amount/date names, and the live preview', async () => {
    const { container } = open();
    const radios = await screen.findByRole('radiogroup', {
      name: 'Name to show',
    });
    expect(within(radios).getAllByRole('radio')).toHaveLength(2);
    const first = screen.getByRole('checkbox', {
      name: new RegExp(`^Donation ${tx(1)}, ₳\\s2,400, October 3, 2026$`),
    });
    expect(first).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: new RegExp(tx(2)) }),
    ).not.toBeChecked();
    expect(dialog()).toHaveTextContent(
      'Paid with 2 other wallets. Your name shows beside your wallet only.',
    );
    const named = screen.getByRole('checkbox', { name: new RegExp(tx(3)) });
    expect(named).toHaveAttribute('aria-disabled', 'true');
    expect(dialog()).toHaveTextContent(
      'Already shows Ada Lovelace. Change it in My donations.',
    );
    const preview = () =>
      screen.getByRole('heading', { name: 'What readers will see' })
        .parentElement!;
    expect(preview()).toHaveTextContent('Kijani Labs');
    expect(preview()).toHaveTextContent('Entity profile · Signed message');
    expect(preview()).not.toHaveTextContent('Proved');
    fireEvent.click(screen.getByRole('radio', { name: /Ada Lovelace/ }));
    expect(preview()).toHaveTextContent('Ada Lovelace');
    expect(preview()).toHaveTextContent('DRep profile · Signed message');
    expect(dialog()).toHaveTextContent('Before you sign');
    await expectNoAxeViolations(container);
  });
  test('Continue asks for a challenge for the chosen name and ticked donations', async () => {
    open();
    fireEvent.click(
      await screen.findByRole('checkbox', { name: new RegExp(tx(2)) }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await title('Prove you control this wallet');
    expect(requestDonorChallenge).toHaveBeenCalledWith({
      source: kijani.source,
      donations: [tx(1), tx(2)],
    });
  });
  test('nothing ticked: Continue is unavailable', async () => {
    open();
    fireEvent.click(
      await screen.findByRole('checkbox', { name: new RegExp(tx(1)) }),
    );
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });
});

describe('the signed message', () => {
  test('shows the challenge character for character and signs exactly those bytes with the stake key', async () => {
    await toSign();
    const shown = document.querySelector('[data-challenge-message]')!;
    expect(shown.textContent).toBe(message);
    expect(dialog()).toHaveTextContent('Signature · no fee');
    expect(dialog()).toHaveTextContent(
      'This challenge can be used once and expires in 10 minutes.',
    );
    await expectNoAxeViolations(dialog());
    fireEvent.click(screen.getByRole('button', { name: 'Sign the message' }));
    await title('Your name was added');
    expect(signData).toHaveBeenCalledExactlyOnceWith(
      addressBech32ToHex(stake),
      challenge.dataHex,
    );
    expect(
      Buffer.from(signData.mock.calls[0][1] as string, 'hex').toString('utf8'),
    ).toBe(shown.textContent);
    expect(proveDonorName).toHaveBeenCalledWith({
      challengeId: challenge.challengeId,
      signature: '84aa',
      signatureKey: coseKey,
      method: 'signed_message',
    });
  });
  test('waiting for wallet is announced and shows the pending action', async () => {
    let resolve!: (value: unknown) => void;
    signData.mockReturnValue(new Promise((done) => (resolve = done)));
    await toSign();
    fireEvent.click(screen.getByRole('button', { name: 'Sign the message' }));
    await title('Waiting for your wallet');
    expect(dialog()).toHaveTextContent('Waiting for wallet…');
    expect(
      screen
        .getAllByRole('status')
        .some((node) => node.textContent === 'Waiting for wallet…'),
    ).toBe(true);
    await act(async () => resolve({ signature: '84aa', key: coseKey }));
    await title('Your name was added');
  });
  test('declining in the wallet: cancelled, and nothing is sent', async () => {
    signData.mockRejectedValue({ code: 3, info: 'user declined' });
    await toSign();
    fireEvent.click(screen.getByRole('button', { name: 'Sign the message' }));
    await title('Nothing was named');
    expect(dialog()).toHaveTextContent(
      'You declined the request in your wallet',
    );
    expect(proveDonorName).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Get a new challenge' }),
    );
    await title('Prove you control this wallet');
    expect(requestDonorChallenge).toHaveBeenCalledTimes(2);
  });
  test('the wallet already carries a name: shown in place, then replaced', async () => {
    vi.mocked(requestDonorChallenge).mockResolvedValue({
      ...challenge,
      replacements: [
        {
          ...mine[0],
          state: 'named',
          name: ada,
          provedAt: '2026-10-24T10:00:00Z',
        },
      ],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await title('This wallet already carries a name');
    expect(dialog()).toHaveTextContent('Ada Lovelace');
    expect(dialog()).toHaveTextContent('Proved October 24, 2026');
    expect(
      screen.getByRole('button', { name: 'Keep the current name' }),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', { name: 'Replace with Kijani Labs' }),
    );
    await title('Prove you control this wallet');
  });
});

describe('outcomes', () => {
  test.each([
    [
      'another_address_signed',
      'That signature is from a different address',
      'it was made by stake_test1uzj…gqj6v. This donation was paid from a wallet whose stake address is stake_test1urtpt…j9th.',
    ],
    ['challenge_expired', 'The challenge expired', 'Nothing was named.'],
    [
      'challenge_used',
      'The name could not be saved',
      'A signature is never used twice',
    ],
    ['name_not_allowed', 'The name could not be saved', 'Nothing was named'],
    ['something_new', 'The name could not be saved', 'Nothing was named'],
  ])(
    'saving refused with %s opens its own dialog',
    async (code, heading, text) => {
      vi.mocked(proveDonorName).mockRejectedValue(refusal(code));
      signData.mockResolvedValue({ signature: '84aa', key: otherKey });
      await toSign();
      fireEvent.click(screen.getByRole('button', { name: 'Sign the message' }));
      await title(heading);
      expect(dialog()).toHaveTextContent(text);
      expect(
        screen
          .getAllByRole('status')
          .some((node) => node.textContent === heading),
      ).toBe(true);
    },
  );
  test('an ended session (401 without a refusal code) asks to sign in again', async () => {
    vi.mocked(proveDonorName).mockRejectedValue(
      Object.assign(new Error('401'), {
        response: { status: 401, data: { message: 'Unauthorized' } },
      }),
    );
    await toSign();
    fireEvent.click(screen.getByRole('button', { name: 'Sign the message' }));
    await title('Sign in to add your name');
  });
  test('a refusal without the payer list (My donations) shows no empty "paid from" section', async () => {
    vi.mocked(requestDonorChallenge).mockRejectedValue(
      refusal('wallet_did_not_pay', 400),
    );
    open({ ...row, wallets: [] });
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await title('This wallet did not pay this donation');
    expect(dialog()).not.toHaveTextContent('This donation was paid from');
    expect(within(dialog()).queryByRole('list')).toBeNull();
  });
  test.each([
    ['wallet_did_not_pay', 'This wallet did not pay this donation'],
    ['script_address', 'This address cannot sign a message'],
    ['invalid_address', 'This address has no stake key'],
    ['rate_limited', 'The name could not be saved'],
  ])(
    'the challenge refused with %s opens its own dialog',
    async (code, heading) => {
      vi.mocked(requestDonorChallenge).mockRejectedValue(refusal(code, 400));
      open();
      fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
      await title(heading);
      expect(dialog()).toHaveTextContent(
        /Nothing was (changed|named)|nothing was signed/,
      );
    },
  );
  test('named: the line as it now reads, and the Donations card shows it at once', async () => {
    const treasury = {
      donations: { data: { series: [], rows: [row] } },
    } as unknown as TreasuryAnalytics;
    client.setQueryData(
      ['analytics', 'treasury', 'preview', 600, 660],
      treasury,
    );
    await toSign();
    fireEvent.click(screen.getByRole('button', { name: 'Sign the message' }));
    await title('Your name was added');
    expect(dialog()).toHaveTextContent(
      'Kijani Labs now shows beside your wallet on 1 donation.',
    );
    expect(dialog()).toHaveTextContent('Proved December 3, 2026');
    const card = client.getQueryData<TreasuryAnalytics>([
      'analytics',
      'treasury',
      'preview',
      600,
      660,
    ]);
    expect(card?.donations.data?.rows[0].wallets[0].name).toMatchObject({
      text: 'Kijani Labs',
      kind: 'entity',
      href: kijani.href,
      method: 'signed_message',
      provedAt: '2026-12-03T09:21:00Z',
      lastConfirmed: false,
    });
    expect(
      screen.queryByRole('link', { name: 'View my donations' }),
    ).toBeNull();
  });
  test('the name signed stays the name shown, even when the names list changes meanwhile', async () => {
    await toSign();
    vi.mocked(getDonorNameChoices).mockResolvedValue([ada]);
    await act(() => client.refetchQueries());
    fireEvent.click(screen.getByRole('button', { name: 'Sign the message' }));
    await title('Your name was added');
    expect(dialog()).toHaveTextContent(
      'Kijani Labs now shows beside your wallet on 1 donation.',
    );
  });
  test('a wallet that cannot sign: offline signing posts the uploaded file, with no transaction', async () => {
    signData.mockRejectedValue({ code: 2, info: 'AddressNotPK' });
    await toSign();
    fireEvent.click(screen.getByRole('button', { name: 'Sign the message' }));
    await title('Sign the challenge offline');
    expect(dialog()).toHaveTextContent('No transaction is asked for.');
    expect(dialog()).toHaveTextContent(`--address ${stake}`);
    const file = new File(
      [JSON.stringify({ COSE_Sign1_hex: '84bb', COSE_Key_hex: coseKey })],
      'signature.json',
      { type: 'application/json' },
    );
    fireEvent.change(document.querySelector('input[type=file]')!, {
      target: { files: [file] },
    });
    await title('Your name was added');
    expect(dialog()).toHaveTextContent(
      'Entity profile · Signed message (offline) · Proved',
    );
    expect(proveDonorName).toHaveBeenCalledWith({
      challengeId: challenge.challengeId,
      signature: '84bb',
      signatureKey: coseKey,
      method: 'signed_message_offline',
    });
  });
  test('"My wallet cannot sign with the stake key" opens offline signing without asking the wallet', async () => {
    await toSign();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'My wallet cannot sign with the stake key',
      }),
    );
    await title('Sign the challenge offline');
    expect(signData).not.toHaveBeenCalled();
    const file = new File(['not json'], 'x.json');
    fireEvent.change(document.querySelector('input[type=file]')!, {
      target: { files: [file] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This file is not a cardano-signer signature.',
    );
    expect(proveDonorName).not.toHaveBeenCalled();
  });
});
