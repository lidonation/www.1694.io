import { act, renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import messages from '../../../messages/en.json';
import { AuthMethod } from '../../../types/auth';
import type { SubmissionOutcome } from '../../../types/transactionOutcome';
import { useDelegateTodRep } from '@/hooks/useDelegateToDRep';
import { findReceipt, updateTransaction } from '@/lib/transactions/receipts';
const m = vi.hoisted(() => ({
  open: vi.fn<(...args: any[]) => void>(),
  close: vi.fn(),
  sign: vi.fn<
    (
      type: string,
      certificates: unknown[],
      options: unknown,
    ) => Promise<SubmissionOutcome>
  >(async () => ({
    status: 'submitted',
    hash: 'ab'.repeat(32),
  })),
  stake: vi.fn(async () => ({ kind: 'stakeRegistration' })),
  vote: vi.fn(async () => ({ kind: 'voteDelegation' })),
  active: 'hot_wallet',
  wallet: {} as Record<string, unknown>,
  alert: vi.fn(),
  retire: vi.fn(async (_: string) => ({ kind: 'drepRetirement' })),
  ownDrep: null as null | {
    is_registered_as_sole_voter: boolean;
    deposit: string | null;
  },
}));
vi.mock('@/context/globalContext', () => ({
  ModalType: {
    DELEGATION: 'delegation',
    DELEGATION_RESULT: 'delegationResult',
  },
  useModals: () => ({ openModal: m.open, closeModal: m.close }),
  useWallet: () => ({
    signAndSubmitTransaction: m.sign,
    buildStakeKeyRegCert: m.stake,
    buildVoteDelegationCert: m.vote,
    buildDRepRetirementCert: m.retire,
    wallet: m.wallet,
    activeWallet: m.active,
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: m.alert,
    addErrorAlert: m.alert,
    addPendingAlert: m.alert,
    addWarningAlert: m.alert,
  }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({ dRep: m.ownDrep }),
}));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push, replace: push, prefetch: vi.fn() }),
  useParams: () => ({ locale: 'en' }),
}));
function setup(client = new QueryClient()) {
  return renderHook(() => useDelegateTodRep(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={messages}>
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    ),
  });
}
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  m.active = AuthMethod.HOT_WALLET;
  m.wallet = {
    isConnected: true,
    stakeKey: 'hex',
    stakeKeyBech32: 'stake',
    addressBech32: 'addr',
    registeredStakeKeysListState: [],
  };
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
test('a sent delegation opens its page, and a second one follows the first instead of sending', async () => {
  const sent = 'ab'.repeat(32);
  const h = setup();
  await act(async () => {
    await h.result.current.delegate('target');
  });
  await act(async () => {
    m.open.mock.calls[0][1].onContinue({
      expectedStakeAddress: 'stake',
      summary: null,
      delegation: { targetName: 'Ada', currentName: 'Grace' },
    });
  });
  expect(push.mock.calls.map(([href]) => href)).toEqual([
    `/en/transactions/${sent}`,
  ]);
  expect(findReceipt(sent)).toMatchObject({
    fees: false,
    subject: {
      kind: 'delegation',
      target: 'target',
      name: 'Ada',
      previous: 'Grace',
      stakeAddress: 'stake',
    },
  });
  await act(async () => {
    await h.result.current.delegate('other');
  });
  expect(push).toHaveBeenCalledTimes(2);
  expect(push.mock.lastCall?.[0]).toBe(`/en/transactions/${sent}`);
  expect(m.sign).toHaveBeenCalledOnce();
  // Once it has landed, delegating again starts a new review.
  updateTransaction(sent, { handled: 'landed' });
  await act(async () => {
    await h.result.current.delegate('other');
  });
  expect(m.open.mock.lastCall?.[0]).toBe('delegation');
});
test.each<SubmissionOutcome>([
  { status: 'declined' },
  { status: 'rejected', reason: 'refused' },
  { status: 'failed', reason: 'insufficient funds' },
])('opens no page after $status', async (outcome) => {
  m.sign.mockResolvedValueOnce(outcome);
  const h = setup();
  await act(async () => {
    await h.result.current.delegate('target');
  });
  await act(async () => {
    m.open.mock.calls[0][1].onContinue({
      expectedStakeAddress: 'stake',
      summary: null,
      delegation: { targetName: 'Ada', currentName: 'Grace' },
    });
  });
  expect(m.open.mock.calls.at(-1)![1]).toMatchObject({
    outcome,
    currentName: 'Grace',
  });
  expect(push).not.toHaveBeenCalled();
});
test('Try again reviews with the wallet session current at retry time', async () => {
  m.sign.mockResolvedValueOnce({ status: 'declined' });
  const h = setup();
  await act(async () => {
    await h.result.current.delegate('target');
  });
  await act(async () => {
    m.open.mock.calls[0][1].onContinue({
      expectedStakeAddress: 'stake',
      summary: null,
    });
  });
  const declined = m.open.mock.calls.at(-1)![1];
  expect(declined.outcome).toEqual({ status: 'declined' });
  m.wallet = { ...m.wallet, stakeKey: 'hex2', stakeKeyBech32: 'stake2' };
  h.rerender();
  await act(async () => {
    declined.onRetry();
  });
  const retried = m.open.mock.calls.at(-1)!;
  expect(retried[0]).toBe('delegation');
  expect(retried[1]).toMatchObject({
    stakeKey: 'hex2',
    stakeAddress: 'stake2',
  });
});
