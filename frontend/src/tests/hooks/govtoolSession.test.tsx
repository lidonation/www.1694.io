import { renderHook } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { usePdfTokenManager } from '@/hooks/usePdfTokenManager';
import { startSession, clearSession } from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';
const mocks = vi.hoisted(() => ({
  sign: vi.fn(),
  open: vi.fn(),
  error: vi.fn(),
  status: vi.fn(),
  challenge: vi.fn(),
  login: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  ModalType: { USERNAME: 'username', SAVE_JWT: 'saveJwt' },
  useWallet: () => ({ signMessage: mocks.sign }),
  useModals: () => ({ openModal: mocks.open }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addErrorAlert: mocks.error }),
}));
vi.mock('@/services/requests/govtoolSession', () => ({
  getGovtoolStatus: mocks.status,
}));
vi.mock('@/services/requests/getPdfChallenge', () => ({
  getPdfChallenge: mocks.challenge,
}));
vi.mock('@/services/requests/loginUserToPdf', () => ({
  loginUserToPdf: mocks.login,
}));
const session = {
  stakeKey: 'stake1',
  loginMethod: AuthMethod.HOT_WALLET,
  expiresAt: '2027-01-01T00:00:00Z',
};
beforeEach(() => {
  vi.resetAllMocks();
  startSession(session);
  mocks.status.mockResolvedValue({ authenticated: false, staySignedIn: false });
  mocks.challenge.mockResolvedValue({ message: 'challenge' });
  mocks.sign.mockResolvedValue({ key: 'ab', signature: 'cd' });
  mocks.login.mockResolvedValue({
    authenticated: true,
    staySignedIn: false,
    user: { govtool_username: 'ada' },
  });
});
afterEach(clearSession);
test('holder and DRep sign-in exchange proofs only and pass no credentials to consent', async () => {
  const { result } = renderHook(() => usePdfTokenManager());
  expect(
    await result.current.performFullLogin(
      'stake1',
      'drep1',
      true,
      AuthMethod.HOT_WALLET,
    ),
  ).toEqual({ loginSuccess: true });
  expect(mocks.login.mock.calls.map(([input]) => input)).toEqual(
    ['stake1', 'drep1'].map((identifier) => ({
      identifier,
      signedMessage: {
        key: 'ab',
        signature: 'cd',
        expectedSignedMessage: 'challenge',
      },
    })),
  );
  expect(mocks.open).toHaveBeenLastCalledWith('saveJwt', {});
  expect(sessionStorage.getItem('pdfUserJwt')).toBeNull();
});
test('a remembered sign-in is reused from server metadata without a wallet prompt', async () => {
  mocks.status.mockResolvedValue({ authenticated: true, staySignedIn: true });
  const { result } = renderHook(() => usePdfTokenManager());
  expect(
    await result.current.ensureAuthenticated(
      'stake1',
      null,
      false,
      AuthMethod.HOT_WALLET,
    ),
  ).toEqual({ loginSuccess: true });
  expect(mocks.sign).not.toHaveBeenCalled();
});
test('an account change while signing prevents completing the old exchange', async () => {
  mocks.sign.mockImplementation(async () => {
    startSession({ ...session, stakeKey: 'other' });
    return { key: 'ab', signature: 'cd' };
  });
  const { result } = renderHook(() => usePdfTokenManager());
  expect(
    await result.current.performFullLogin(
      'stake1',
      null,
      false,
      AuthMethod.HOT_WALLET,
    ),
  ).toEqual({ loginFailed: true });
  expect(mocks.login).not.toHaveBeenCalled();
});
test('an old status response cannot authorize an action in a new session', async () => {
  mocks.status.mockImplementation(async () => {
    startSession({ ...session, stakeKey: 'other' });
    return { authenticated: true, staySignedIn: true };
  });
  const { result } = renderHook(() => usePdfTokenManager());
  expect(
    await result.current.ensureAuthenticated(
      'stake1',
      null,
      false,
      AuthMethod.HOT_WALLET,
    ),
  ).toEqual({ loginFailed: true });
  expect(mocks.sign).not.toHaveBeenCalled();
});
test.each([400, 401, 403])(
  'a GovTool rejection on refresh (%i) asks for a fresh sign-in',
  async (status) => {
    mocks.status.mockRejectedValueOnce(
      Object.assign(new Error('rejected'), {
        isAxiosError: true,
        response: { status, data: { code: 'govtool_rejected' } },
      }),
    );
    const { result } = renderHook(() => usePdfTokenManager());
    expect(await result.current.validateAndRefreshToken()).toEqual({
      tokenExists: false,
    });
  },
);
