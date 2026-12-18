import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  aiCallbackPath,
  clearRationaleResume,
  rationaleResumeRequested,
  codeChallenge,
  finishAiConnect,
  onAiConnected,
  startAiConnect,
} from '@/lib/aiAssist/connect';

const api = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));

const KEY = 'voting-center-ai-connect';
const pending = (overrides: Record<string, unknown> = {}) =>
  localStorage.setItem(
    KEY,
    JSON.stringify({
      provider: 'openrouter',
      role: 'committee',
      credential: 'cc1me',
      verifier: 'v'.repeat(43),
      state: 's'.repeat(43),
      returnTo: `${window.location.origin}/en/voting-center/vote`,
      startedAt: Date.now(),
      ...overrides,
    }),
  );
const params = (query: string) => new URLSearchParams(query);

beforeEach(() => {
  localStorage.clear();
  api.post.mockReset();
});
afterEach(() => vi.restoreAllMocks());

test('derives the S256 challenge the way OpenRouter checks it', async () => {
  // Expected value from Python's hashlib and base64.urlsafe_b64encode.
  await expect(
    codeChallenge('dBjftJeZ4CVP-mJ0kRfS6GzK9HZqAhKFePlh2yX5Yt8'),
  ).resolves.toBe('87O9nkxg_ZpIYEur7qTWDGHsXFjMTL5BqCBB6vuTMz8');
  expect(aiCallbackPath('en', 'openrouter')).toBe(
    '/en/voting-center/connect/openrouter',
  );
});

test('starts in a popup with a fresh verifier kept only in this browser', async () => {
  const popup = { closed: false, close: vi.fn(), location: { href: '' } };
  vi.spyOn(window, 'open').mockReturnValue(popup as never);
  api.post.mockResolvedValue({
    data: { url: 'https://openrouter.ai/auth?x=1' },
  });
  await startAiConnect('openrouter', 'drep', 'de', 'drep1me');
  expect(popup).toHaveProperty('opener', null);
  expect(popup.location.href).toBe('https://openrouter.ai/auth?x=1');
  const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  const [url, body] = api.post.mock.calls[0];
  expect(url).toBe('/voting-center/ai/openrouter/authorize');
  expect(body).toEqual({
    role: 'drep',
    credential: 'drep1me',
    callbackUrl: `${window.location.origin}/de/voting-center/connect/openrouter`,
    codeChallenge: await codeChallenge(stored.verifier),
    state: stored.state,
  });
  expect(JSON.stringify(body)).not.toContain(stored.verifier);
  expect(stored.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);

  api.post.mockRejectedValueOnce(new Error('offline'));
  await expect(
    startAiConnect('openrouter', 'drep', 'de', 'drep1me'),
  ).rejects.toThrow();
  expect(popup.close).toHaveBeenCalled();
  expect(localStorage.getItem(KEY)).toBeNull();
});

test('a connection started from the rationale dialog returns to that dialog', async () => {
  vi.spyOn(window, 'open').mockReturnValue(null);
  const assign = vi.fn();
  vi.spyOn(window, 'location', 'get').mockReturnValue({
    ...window.location,
    href: `${window.location.origin}/en/voting-center/vote?tab=drep`,
    origin: window.location.origin,
    assign,
  });
  api.post.mockResolvedValue({
    data: { url: 'https://openrouter.ai/auth?x=1' },
  });
  const ref = `${'a'.repeat(64)}#2`;
  await startAiConnect('openrouter', 'drep', 'en', 'drep1me', ref);
  expect(assign).toHaveBeenCalledWith('https://openrouter.ai/auth?x=1');
  const back = new URL(JSON.parse(localStorage.getItem(KEY) ?? '{}').returnTo);
  expect(back.pathname).toBe('/en/voting-center/vote');
  expect(back.searchParams.get('tab')).toBe('drep');
  expect(back.searchParams.get('rationale')).toBe(ref);
});

test('a resume request names one action and clears without touching the rest of the address', () => {
  const ref = `${'a'.repeat(64)}#2`;
  window.history.replaceState(
    null,
    '',
    `/en/voting-center/vote?tab=drep&rationale=${encodeURIComponent(ref)}#queue`,
  );
  expect(rationaleResumeRequested(`${'b'.repeat(64)}#0`)).toBe(false);
  expect(rationaleResumeRequested(ref)).toBe(true);
  clearRationaleResume();
  expect(rationaleResumeRequested(ref)).toBe(false);
  expect(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  ).toBe('/en/voting-center/vote?tab=drep#queue');
  window.history.replaceState(null, '', '/');
});

test('connects with the saved verifier only when the state matches, then tells the dialog', async () => {
  const heard = vi.fn();
  const stop = onAiConnected(heard);
  api.post.mockResolvedValue({
    data: {
      provider: 'openrouter',
      keyHash: 'f'.repeat(64),
      connectedAt: 'now',
    },
  });
  pending();
  await expect(
    finishAiConnect('openrouter', params(`code=abc&state=${'s'.repeat(43)}`)),
  ).resolves.toEqual({
    status: 'connected',
    returnTo: `${window.location.origin}/en/voting-center/vote`,
  });
  expect(api.post).toHaveBeenCalledWith(
    '/voting-center/ai/openrouter/connect',
    {
      role: 'committee',
      credential: 'cc1me',
      code: 'abc',
      codeVerifier: 'v'.repeat(43),
    },
  );
  expect(localStorage.getItem(KEY)).toBeNull();
  await vi.waitFor(() =>
    expect(heard).toHaveBeenCalledWith({
      provider: 'openrouter',
      role: 'committee',
    }),
  );
  stop();
});

test.each([
  ['a declined approval', () => pending(), '', 'declined'],
  ['a mismatched state', () => pending(), 'code=abc&state=other', 'expired'],
  ['no saved request', () => {}, 'code=abc&state=x', 'expired'],
  [
    'a stale request',
    () => pending({ startedAt: Date.now() - 11 * 60_000 }),
    `code=abc&state=${'s'.repeat(43)}`,
    'expired',
  ],
] as const)(
  'does not spend the code on %s',
  async (_, setup, query, status) => {
    setup();
    await expect(
      finishAiConnect('openrouter', params(query)),
    ).resolves.toMatchObject({
      status,
    });
    expect(api.post).not.toHaveBeenCalled();
  },
);

test('a stale callback cannot consume a newer approval', async () => {
  pending();
  await finishAiConnect('openrouter', params('code=abc&state=other'));
  expect(localStorage.getItem(KEY)).not.toBeNull();
});

test('never sends the person back to another site', async () => {
  pending({ returnTo: 'https://evil.example/' });
  await expect(
    finishAiConnect('openrouter', params(`state=${'s'.repeat(43)}`)),
  ).resolves.toEqual({
    status: 'declined',
    returnTo: null,
  });
});
