import axiosInstance from '@/services/axiosInstance';
import { LOGIN_TOKEN_1694 } from '@/constants/storage';
import { updateOAuth } from '@/services/requests/oAuthQueries';

jest.mock('@/constants', () => ({
  urls: { baseServerUrl: 'http://localhost/' },
}));
jest.mock('@/lib', () => ({
  getDataFromSession: (key) =>
    JSON.parse(globalThis.sessionStorage.getItem(key) || 'null'),
}));
const session = () =>
  `e30.${btoa(JSON.stringify({ stakeKey: 'stake_test1', sessionVersion: 1, exp: Date.now() / 1000 + 1000 }))}.sig`;
const adapter = jest.fn(async (config) => ({
  data: {},
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
}));
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  jest.clearAllMocks();
  axiosInstance.defaults.adapter = adapter;
});
it('sends the session from the same local storage used by login', async () => {
  const token = session();
  localStorage.setItem(LOGIN_TOKEN_1694, JSON.stringify(token));
  await axiosInstance.get('auth/oauth/providers');
  expect(adapter.mock.calls[0][0].headers['Authorization-1694']).toBe(
    `Bearer ${token}`,
  );
});
it('does not send an absent or session-storage-only 1694 session', async () => {
  sessionStorage.setItem(LOGIN_TOKEN_1694, JSON.stringify(session()));
  await axiosInstance.get('auth/oauth/providers');
  expect(
    adapter.mock.calls[0][0].headers['Authorization-1694'],
  ).toBeUndefined();
});
it('uses POST for the existing update route', async () => {
  await updateOAuth({ accessToken: 'new' });
  expect(adapter.mock.calls[0][0]).toMatchObject({
    method: 'post',
    url: 'auth/oauth/update',
  });
});
it.each(['https://govtool.example/users/edit', '//govtool.example/users/edit'])(
  'never sends the 1694 session to another origin: %s',
  async (url) => {
    localStorage.setItem(LOGIN_TOKEN_1694, JSON.stringify(session()));
    await axiosInstance.post(url, {});
    expect(
      adapter.mock.calls[0][0].headers['Authorization-1694'],
    ).toBeUndefined();
  },
);

it('attaches the session to notes and timeline calls and omits it after sign-out', async () => {
  const { getNotes } = await import('@/services/requests/getNotes');
  const { getSingleNote } = await import('@/services/requests/getSingleNote');
  const { getComments } = await import('@/services/requests/getComments');
  const { getDRepTimeline } = await import(
    '@/services/requests/getDRepTimeline'
  );
  const read = async () => {
    await getDRepTimeline('drep');
    await getNotes({ stakeKey: 'stake', stakeKeyBech32: 'stake-bech32' });
    await getSingleNote(1);
    await getComments(1, 'note');
  };
  const token = session();
  localStorage.setItem(LOGIN_TOKEN_1694, JSON.stringify(token));
  await read();
  for (const [config] of adapter.mock.calls)
    expect(config.headers['Authorization-1694']).toBe(`Bearer ${token}`);
  adapter.mockClear();
  localStorage.clear();
  await read();
  for (const [config] of adapter.mock.calls)
    expect(config.headers['Authorization-1694']).toBeUndefined();
});
