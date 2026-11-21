import { usePdfTokenManager } from '@/hooks/usePdfTokenManager';
import { useWallet } from '@/context/globalContext';
import { useOAuth } from '@/hooks/useOAuth';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { getOAuthProvider } from '@/services/requests/oAuthQueries';
import { decodeJWT, deleteDataFromSession, getDataFromSession } from '@/lib';

jest.mock('@/context/globalContext', () => ({
  useWallet: jest.fn(),
  useModals: () => ({ openModal: jest.fn() }),
}));
jest.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: jest.fn(),
}));
jest.mock('@/hooks/useOAuth', () => ({ useOAuth: jest.fn() }));
jest.mock('@/services/requests/oAuthQueries', () => ({
  getOAuthProvider: jest.fn(),
}));
jest.mock('@/services/requests/getPdfChallenge', () => ({}));
jest.mock('@/services/requests/getRefreshToken', () => ({}));
jest.mock('@/services/requests/loginUserToPdf', () => ({}));
jest.mock('@/lib/pdfJwtHelper', () => ({}));
jest.mock('@/lib', () => ({
  decodeJWT: jest.fn(),
  deleteDataFromSession: jest.fn(),
  getDataFromSession: jest.fn(),
  saveDataInSession: jest.fn(),
}));

const setUserInfo = jest.fn();
const refresh = jest.fn();
const errorAlert = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  useWallet.mockReturnValue({
    setUserInfo,
    wallet: { stakeKeyBech32: 'stakeA' },
    user: { externalLogins: { govtools: { jwt: 'old' } } },
  });
  useOAuth.mockReturnValue({ handleRefreshOAuth: refresh });
  useGlobalNotifications.mockReturnValue({ addErrorAlert: errorAlert });
  getDataFromSession.mockReturnValue('old');
  decodeJWT.mockReturnValue({ exp: 1 });
});
it.each(['read', 'refresh'])(
  'returns to sign-in without an error when the saved %s is missing',
  async (missing) => {
    const notFound = { response: { status: 404 } };
    getOAuthProvider.mockReset();
    if (missing === 'read') getOAuthProvider.mockRejectedValue(notFound);
    else {
      getOAuthProvider.mockResolvedValue({ accessToken: 'old' });
      refresh.mockRejectedValue(notFound);
    }
    expect(await usePdfTokenManager().validateAndRefreshToken()).toMatchObject({
      tokenExists: false,
    });
    expect(deleteDataFromSession).toHaveBeenCalledWith('pdfUserJwt');
    expect(deleteDataFromSession).toHaveBeenCalledWith('pdfUserRefreshToken');
    expect(setUserInfo).toHaveBeenCalledWith({
      externalLogins: { govtools: undefined },
    });
    expect(errorAlert).not.toHaveBeenCalled();
  },
);
