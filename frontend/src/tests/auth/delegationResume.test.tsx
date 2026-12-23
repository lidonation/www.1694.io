import type { SignInIntent } from '@/auth/sessionState';
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { useDelegateTodRep } from '@/hooks/useDelegateToDRep';
const m = vi.hoisted(() => ({
  connected: false,
  intent: null as SignInIntent | null,
  open: vi.fn(),
  request: vi.fn(),
  take: vi.fn(),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    requestSignIn: m.request,
    pendingIntent: m.intent,
    takeIntent: m.take,
  }),
}));
vi.mock('@/context/globalContext', () => ({
  ModalType: { DELEGATION: 'delegation' },
  useModals: () => ({ openModal: m.open, closeModal: vi.fn() }),
  useWallet: () => ({
    wallet: {
      isConnected: m.connected,
      stakeKey: m.connected ? 'hex' : null,
      stakeKeyBech32: m.connected ? 'stakeA' : null,
      registeredStakeKeysListState: [],
      dRepIdBech32: undefined,
    },
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addErrorAlert: vi.fn() }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({}),
}));
vi.mock('@/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
beforeEach(() => {
  m.connected = false;
  m.intent = null;
  vi.clearAllMocks();
  m.take.mockImplementation(() => {
    const i = m.intent;
    m.intent = null;
    return i;
  });
});
const wrapper = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    {children}
  </NextIntlClientProvider>
);
test('signed-out Delegate opens sign-in and resumes the same target at confirmation, never submitting', async () => {
  const view = renderHook(() => useDelegateTodRep(), { wrapper });
  await act(async () => {
    await view.result.current.delegate('drepTarget', { isRetired: true });
  });
  expect(m.request).toHaveBeenCalledWith({
    kind: 'delegate',
    drepId: 'drepTarget',
    isRetired: true,
  });
  expect(m.open).not.toHaveBeenCalled();
  view.unmount();
  m.connected = true;
  m.intent = { kind: 'delegate', drepId: 'drepTarget', isRetired: true };
  renderHook(() => useDelegateTodRep(), { wrapper });
  await waitFor(() =>
    expect(m.open).toHaveBeenCalledWith(
      'delegation',
      expect.objectContaining({
        targetId: 'drepTarget',
        isRetired: true,
        stakeAddress: 'stakeA',
      }),
    ),
  );
  expect(m.open).toHaveBeenCalledOnce();
  expect(m.take).toHaveBeenCalledOnce();
});
test('sign-in without a delegate intent does not open delegation', () => {
  m.connected = true;
  m.intent = { kind: 'claim', drepId: 'drepTarget' };
  renderHook(() => useDelegateTodRep(), { wrapper });
  expect(m.take).not.toHaveBeenCalled();
  expect(m.open).not.toHaveBeenCalled();
});
