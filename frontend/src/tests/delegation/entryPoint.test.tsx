import { act, renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import messages from '../../../messages/en.json';
import { AuthMethod } from '../../../types/auth';
import { useDelegateTodRep } from '@/hooks/useDelegateToDRep';
const m = vi.hoisted(() => ({
  open: vi.fn<(...args: any[]) => void>(),
  close: vi.fn(),
  sign: vi.fn(async (..._: any[]) => ({ resultHash: 'hash' })),
  stake: vi.fn(async () => ({ kind: 'stakeRegistration' })),
  vote: vi.fn(async () => ({ kind: 'voteDelegation' })),
  active: 'hot_wallet',
  alert: vi.fn(),
  retire: vi.fn(async (_: string) => ({ kind: 'drepRetirement' })),
  ownDrep: null as null | {
    is_registered_as_sole_voter: boolean;
    deposit: string | null;
  },
}));
vi.mock('@/context/globalContext', () => ({
  ModalType: { DELEGATION: 'delegation' },
  useModals: () => ({ openModal: m.open, closeModal: m.close }),
  useWallet: () => ({
    signAndSubmitTransaction: m.sign,
    buildStakeKeyRegCert: m.stake,
    buildVoteDelegationCert: m.vote,
    buildDRepRetirementCert: m.retire,
    wallet: {
      isConnected: true,
      stakeKey: 'hex',
      stakeKeyBech32: 'stake',
      addressBech32: 'addr',
      registeredStakeKeysListState: [],
    },
    activeWallet: m.active,
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: m.alert,
    addErrorAlert: m.alert,
    addPendingAlert: m.alert,
  }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({ dRep: m.ownDrep }),
}));
vi.mock('@/lib', () => ({ pollTransaction: async () => true }));
function setup() {
  return renderHook(() => useDelegateTodRep(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={messages}>
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    ),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  m.active = AuthMethod.HOT_WALLET;
  m.ownDrep = null;
});
test('every call opens confirmation, duplicate entry clicks are ignored, and Cancel builds/signs nothing', async () => {
  const h = setup();
  await act(async () => {
    await h.result.current.delegate('target');
    await h.result.current.delegate('target');
  });
  expect(m.open).toHaveBeenCalledTimes(1);
  expect(m.sign).not.toHaveBeenCalled();
  expect(m.stake).not.toHaveBeenCalled();
  act(() => m.open.mock.calls[0][1].onCancel());
  expect(m.sign).not.toHaveBeenCalled();
  expect(h.result.current.isDelegating).toBeNull();
});
test.each([AuthMethod.HOT_WALLET, AuthMethod.CARDANO_SIGNER])(
  'Continue preserves certificates and the transaction path for %s',
  async (provider) => {
    m.active = provider;
    const h = setup();
    await act(async () => {
      await h.result.current.delegate('target', { isRetired: true });
    });
    const p = m.open.mock.calls[0][1];
    expect(p.isRetired).toBe(true);
    expect(p.autoSign).toBe(provider === AuthMethod.HOT_WALLET);
    await act(async () => {
      p.onContinue({
        protocolParams: { key_deposit: '3500000' },
        expectedStakeAddress: 'stake',
        summary: null,
      });
    });
    expect(m.sign).toHaveBeenCalledOnce();
    expect(m.sign.mock.calls[0][1]).toEqual([
      { kind: 'stakeRegistration' },
      { kind: 'voteDelegation' },
    ]);
  },
);
test('an own DRep registration without a known deposit is refused before review', async () => {
  m.ownDrep = { is_registered_as_sole_voter: true, deposit: null };
  const h = setup();
  await act(async () => {
    await h.result.current.delegate('target');
  });
  expect(m.open).not.toHaveBeenCalled();
  expect(m.alert).toHaveBeenCalledWith(
    messages.delegationReview.soleVoterDepositUnavailable,
  );
  expect(h.result.current.isDelegating).toBeNull();
});
test('the own-DRep retirement disclosed in review is the one that is built', async () => {
  m.ownDrep = { is_registered_as_sole_voter: true, deposit: '500000000' };
  const h = setup();
  await act(async () => {
    await h.result.current.delegate('target');
  });
  const p = m.open.mock.calls[0][1];
  expect(p.ownDrepRetirement.deposit).toBe('500000000');
  m.ownDrep = { is_registered_as_sole_voter: true, deposit: '1' };
  await act(async () => {
    p.onContinue({ expectedStakeAddress: 'stake', summary: null });
  });
  expect(m.retire).toHaveBeenCalledWith('500000000');
  expect(m.sign.mock.calls[0][1][0]).toEqual({ kind: 'drepRetirement' });
});
