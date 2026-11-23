import { getSessionToken } from '@/auth/session';
import { LOGIN_TOKEN_1694 } from '@/constants/storage';
const token = (payload) => `e30.${btoa(JSON.stringify(payload))}.sig`;
beforeEach(() => localStorage.clear());
it.each([
  {},
  { sessionVersion: 0 },
  { sessionVersion: 1, exp: 1 },
  { sessionVersion: 1 },
  null,
])('ignores old, malformed or expired sessions: %j', (payload) => {
  localStorage.setItem(
    LOGIN_TOKEN_1694,
    JSON.stringify(payload === null ? 'not-a-jwt' : token(payload)),
  );
  expect(getSessionToken()).toBeNull();
});
it('accepts a fresh session from login storage', () => {
  const value = token({ sessionVersion: 1, exp: Date.now() / 1000 + 60 });
  localStorage.setItem(LOGIN_TOKEN_1694, JSON.stringify(value));
  expect(getSessionToken()).toBe(value);
});
