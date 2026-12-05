import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { createAgent } from '@ui-sdk/react/agent';
import en from '../../../messages/en.json';
import { DonorLine } from '@/components/analytics/DonorLine';
import type { DonorLineProps } from '@/components/analytics/donor.types';
import type { TreasuryDonorWallet } from '@/components/analytics/treasury.types';
import { useAuth } from '@/context/authContext';
import { expectNoAxeViolations } from './ui/helpers';

vi.mock('@/context/authContext', () => ({ useAuth: vi.fn() }));
const wallet: TreasuryDonorWallet = {
  address: 'addr_test1'.padEnd(108, 'q'),
  additionalAddressCount: 0,
  stakeAddress: 'stake_test_reader',
  name: null,
  cannotCarryName: null,
};
const name: NonNullable<TreasuryDonorWallet['name']> = {
  text: 'Baobab Stake Collective',
  kind: 'entity',
  href: '/entities/baobab',
  method: 'signed_message',
  provedAt: '2026-11-19T23:59:00Z',
  lastConfirmed: false,
};
function line(props: DonorLineProps = { wallet }) {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <DonorLine {...props} />
    </NextIntlClientProvider>,
  );
}
beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({
    isAuthenticated: false,
    accountInfo: null,
  } as ReturnType<typeof useAuth>);
});
test.each(['entity', 'drep'] as const)(
  'named %s exposes the address, linked name, control statement, source, method and date in order',
  async (kind) => {
    const { container } = line({
      wallet: {
        ...wallet,
        name: {
          ...name,
          kind,
          href: kind === 'drep' ? '/dreps/drep1example' : name.href,
        },
      },
    });
    const link = screen.getByRole('link', { name: name.text });
    expect(link).toHaveAttribute(
      'href',
      kind === 'drep' ? '/en/dreps/drep1example' : '/en/entities/baobab',
    );
    const text = container.textContent!;
    const parts = [
      'addr_test1',
      name.text,
      'Controls a wallet that paid this donation',
      kind === 'drep' ? 'DRep profile' : 'Entity profile',
      'Signed message',
      'Proved',
    ];
    for (let i = 1; i < parts.length; i++)
      expect(text.indexOf(parts[i])).toBeGreaterThan(
        text.indexOf(parts[i - 1]),
      );
    expect(text).toContain('2026');
    expect(text).not.toMatch(/verified|owner/i);
    expect(
      screen.getByRole('button', { name: `Copy address ${wallet.address}` }),
    ).toBeEnabled();
    await expectNoAxeViolations(container);
  },
);
test('an old offline proof uses Last confirmed above the name without a Proved date', () => {
  const { container } = line({
    wallet: {
      ...wallet,
      additionalAddressCount: 2,
      name: {
        ...name,
        method: 'signed_message_offline' as const,
        provedAt: '2025-10-24T00:00:00Z',
        lastConfirmed: true,
      },
    },
  });
  expect(screen.getByText(/Last confirmed.*2025/)).toBeInTheDocument();
  expect(screen.getByText(/Signed message.*offline/i)).toBeInTheDocument();
  expect(screen.queryByText(/Proved/)).not.toBeInTheDocument();
  expect(container.textContent!.indexOf('Last confirmed')).toBeLessThan(
    container.textContent!.indexOf(name.text),
  );
  expect(
    screen.getByText('+ 2 more addresses of this wallet'),
  ).toBeInTheDocument();
});
test.each([
  [null, 'No name'],
  [
    'script',
    'Held by a script, which cannot sign a message. It cannot carry a name yet.',
  ],
  [
    'no_stake_key',
    'This address has no stake key. It cannot carry a name yet.',
  ],
] as const)(
  'unnamed reason %s remains explicit and cannot offer a naming action',
  (cannotCarryName, message) => {
    line({ wallet: { ...wallet, cannotCarryName }, onName: vi.fn() });
    expect(screen.getByText('No name')).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /your name/ }),
    ).not.toBeInTheDocument();
  },
);
test('only an authenticated matching stake address gets the badge; naming links stay absent until wired', () => {
  vi.mocked(useAuth).mockReturnValue({
    isAuthenticated: true,
    accountInfo: { stakeKeyBech32: wallet.stakeAddress },
  } as ReturnType<typeof useAuth>);
  const view = line();
  expect(
    screen.getByText('Paid from the wallet you are signed in with'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Add your name' }),
  ).not.toBeInTheDocument();
  view.unmount();
  vi.mocked(useAuth).mockReturnValue({
    isAuthenticated: true,
    accountInfo: { stakeKeyBech32: 'another-wallet' },
  } as ReturnType<typeof useAuth>);
  line();
  expect(screen.getByText('No name')).toBeInTheDocument();
  expect(
    screen.queryByText('Paid from the wallet you are signed in with'),
  ).not.toBeInTheDocument();
});
test.each([false, true])(
  'the matching wallet invokes the wired %s naming action',
  async (named) => {
    vi.mocked(useAuth).mockReturnValue({
      isAuthenticated: true,
      accountInfo: { stakeKeyBech32: wallet.stakeAddress },
    } as ReturnType<typeof useAuth>);
    const onName = vi.fn();
    const value = { ...wallet, name: named ? name : null };
    line({ wallet: value, onName });
    await act(async () => {
      await createAgent().act({
        steps: [
          {
            ref: named ? 'Manage your name' : 'Add your name',
            action: 'press',
          },
        ],
      });
    });
    expect(onName).toHaveBeenCalledWith(value);
  },
);
test.each(['proposal_deposit', 'pool_deposit', null] as const)(
  'a %s deposit has no address and explains why it cannot carry a name',
  (depositKind) => {
    const { container } = line({ depositKind });
    expect(screen.getByText('Deposit not returned')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Nobody chose to make this donation, so it cannot carry a name.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(container.textContent).not.toContain('addr');
  },
);
test('copy writes the whole address, reports denial visibly, and stays available for retry', async () => {
  const writeText = vi
    .fn()
    .mockRejectedValueOnce(new Error('denied'))
    .mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  line();
  const button = screen.getByRole('button', {
    name: `Copy address ${wallet.address}`,
  });
  fireEvent.click(button);
  expect(await screen.findByText('Copy failed')).toBeInTheDocument();
  fireEvent.click(button);
  expect(await screen.findByText('Copied')).toBeInTheDocument();
  expect(writeText).toHaveBeenLastCalledWith(wallet.address);
  expect(button).toBeEnabled();
});
