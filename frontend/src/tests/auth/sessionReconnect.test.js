import { AuthenticationService } from '@/auth/authService';
import { userLogin } from '@/services/requests/userLogin';
import { LOGIN_TOKEN_1694 } from '@/constants/storage';
jest.mock('@/services/requests/userLogin', () => ({ userLogin: jest.fn() }));
jest.mock('@/lib', () => {
  const storage = jest.requireActual('@/lib/localStorage');
  return { ...storage };
});
const token = (version) =>
  `e30.${btoa(JSON.stringify({ sessionVersion: version, exp: Date.now() / 1000 + 60 }))}.sig`;
beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
});
it.each([undefined, 1])(
  'renews old sessions but silently reuses current sessions: %s',
  async (version) => {
    localStorage.setItem('active_provider', JSON.stringify('login_file'));
    localStorage.setItem(LOGIN_TOKEN_1694, JSON.stringify(token(version)));
    userLogin.mockResolvedValue({ access_token: token(1) });
    const provider = {
      reconnect: jest.fn(async () => ({
        success: true,
        accountInfo: {
          stakeKeyBech32: 'stakeA',
          loginCredentials: { signature: 'sig', key: 'key' },
        },
      })),
    };
    const service = new AuthenticationService();
    service.registerProvider('login_file', provider);
    expect((await service.reconnect()).success).toBe(true);
    expect(provider.reconnect).toHaveBeenCalledWith({ silent: version === 1 });
    expect(userLogin).toHaveBeenCalledTimes(version === 1 ? 0 : 1);
  },
);
it('does not claim reconnection succeeded when session renewal failed', async () => {
  localStorage.setItem('active_provider', JSON.stringify('login_file'));
  userLogin.mockRejectedValue(new Error('rejected'));
  const service = new AuthenticationService();
  service.registerProvider('login_file', {
    reconnect: async () => ({
      success: true,
      accountInfo: {
        stakeKeyBech32: 'stakeA',
        loginCredentials: { signature: 'sig', key: 'key' },
      },
    }),
  });
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  try {
    expect((await service.reconnect()).success).toBe(false);
  } finally {
    error.mockRestore();
    log.mockRestore();
  }
});
it('does not activate a provider when renewal fails', async () => {
  localStorage.setItem('active_provider', JSON.stringify('login_file'));
  userLogin.mockRejectedValue(new Error('rejected'));
  const service = new AuthenticationService();
  service.registerProvider('login_file', {
    reconnect: async () => ({
      success: true,
      accountInfo: {
        stakeKeyBech32: 'stakeA',
        loginCredentials: { signature: 'sig', key: 'key' },
      },
    }),
  });
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  try {
    expect((await service.reconnect()).success).toBe(false);
    expect(service.getActiveProviderName()).toBeNull();
  } finally {
    error.mockRestore();
    log.mockRestore();
  }
});
it('does not reconnect without a session or credentials to renew it', async () => {
  localStorage.setItem('active_provider', JSON.stringify('login_file'));
  const service = new AuthenticationService();
  service.registerProvider('login_file', {
    reconnect: async () => ({
      success: true,
      accountInfo: { stakeKeyBech32: 'stakeA' },
    }),
  });
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    expect((await service.reconnect()).success).toBe(false);
    expect(service.getActiveProviderName()).toBeNull();
  } finally {
    error.mockRestore();
  }
});
