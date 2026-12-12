import { afterEach, expect, test, vi } from 'vitest';
import axiosInstance from '@/services/axiosInstance';
import { getPdfChallenge } from '@/services/requests/getPdfChallenge';
import { loginUserToPdf } from '@/services/requests/loginUserToPdf';
import { getRefreshToken } from '@/services/requests/getRefreshToken';
import { postUsernameToGovTool } from '@/services/requests/postUsernameToGovTool';
import { keepGovtoolSignin } from '@/services/requests/govtoolSession';

const original = axiosInstance.defaults.adapter;
afterEach(() => {
  axiosInstance.defaults.adapter = original;
  localStorage.clear();
  sessionStorage.clear();
});
test('all app and relay requests omit GovTool credentials and remove historical storage', async () => {
  for (const storage of [localStorage, sessionStorage]) {
    storage.setItem('pdfUserJwt', JSON.stringify({ value: 'private-access' }));
    storage.setItem(
      'pdfUserRefreshToken',
      JSON.stringify({ value: 'private-refresh' }),
    );
  }
  const adapter = vi.fn(async (config) => ({
    data: {},
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }));
  axiosInstance.defaults.adapter = adapter;
  for (const path of [
    '/notes/new',
    '/reactions/add',
    '/auth/login',
    '/actions-proposals/5/comments',
    '/actions-proposals/poll/votes',
  ])
    await axiosInstance.post(path, {});
  for (const [config] of adapter.mock.calls) {
    expect(config.headers.has('Authorization')).toBe(false);
    expect(config.withCredentials).toBe(true);
    expect(JSON.stringify(config)).not.toMatch(
      /private-access|private-refresh/,
    );
  }
  for (const storage of [localStorage, sessionStorage]) {
    expect(storage.getItem('pdfUserJwt')).toBeNull();
    expect(storage.getItem('pdfUserRefreshToken')).toBeNull();
  }
});
test('challenge, sign-in, username, consent and refresh use only relative backend routes', async () => {
  const adapter = vi.fn(async (config) => ({
    data: {
      authenticated: true,
      staySignedIn: true,
      user: { govtool_username: 'ada' },
    },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }));
  axiosInstance.defaults.adapter = adapter;
  await getPdfChallenge({ query: '?identifier=stake1' });
  await loginUserToPdf({
    identifier: 'stake1',
    signedMessage: {
      key: 'ab',
      signature: 'cd',
      expectedSignedMessage: 'challenge',
    },
  });
  await postUsernameToGovTool({ govtoolUsername: 'ada' });
  await keepGovtoolSignin();
  await getRefreshToken();
  expect(adapter.mock.calls.map(([config]) => config.url)).toEqual([
    'auth/govtool/challenge',
    'auth/govtool/login',
    'auth/govtool/username',
    'auth/govtool/consent',
    'auth/govtool/refresh',
  ]);
  for (const [config] of adapter.mock.calls)
    expect(JSON.stringify(config)).not.toMatch(
      /pdfUser|refreshToken|accessToken|Bearer/,
    );
});
