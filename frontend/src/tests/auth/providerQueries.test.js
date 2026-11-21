import { useGetOAuthProviders } from '@/hooks/useOAuth';
import { useQuery } from 'react-query';
import { useAuth } from '@/context/authContext';
import { LOGIN_TOKEN_1694 } from '@/constants/storage';
jest.mock('react-query', () => ({ useQuery: jest.fn(() => ({})) }));
jest.mock('@/context/authContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/services/requests/oAuthQueries', () => ({}));
beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
});
it.each([false, true])(
  'does not query without a stored session (authenticated=%s)',
  (authenticated) => {
    useAuth.mockReturnValue({ isAuthenticated: authenticated });
    useGetOAuthProviders('stakeA');
    expect(useQuery.mock.calls[0][2].enabled).toBe(false);
  },
);
it.each([false, true])(
  'queries only after signed-in state and a session exist (authenticated=%s)',
  (authenticated) => {
    useAuth.mockReturnValue({ isAuthenticated: authenticated });
    localStorage.setItem(
      LOGIN_TOKEN_1694,
      JSON.stringify(
        `e30.${btoa(JSON.stringify({ stakeKey: 'stakeA', sessionVersion: 1, exp: Date.now() / 1000 + 1000 }))}.sig`,
      ),
    );
    useGetOAuthProviders('stakeA');
    expect(useQuery.mock.calls[0][2].enabled).toBe(authenticated);
  },
);
