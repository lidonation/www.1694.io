import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, vi } from 'vitest';
import axiosInstance from '@/services/axiosInstance';
import { getAuthSession } from '@/services/requests/authSession';

const srcRoot = path.resolve(import.meta.dirname, '../..');

test('removes the unused legacy session request without banning session lookup', () => {
  const obsoleteHelper = ['get', 'Session'].join('');
  expect(
    existsSync(path.join(srcRoot, 'services/requests', `${obsoleteHelper}.ts`)),
  ).toBe(false);
  const sources = globSync('**/*.{js,jsx,ts,tsx}', { cwd: srcRoot });
  expect(sources).toContain('services/requests/authSession.ts');
  const references = sources.filter((file) =>
    new RegExp(`\\b${obsoleteHelper}\\b`).test(
      readFileSync(path.join(srcRoot, file), 'utf8'),
    ),
  );
  expect(references).toEqual([]);
});

test('restores the cookie session with GET and no signed payload', async () => {
  const session = {
    stakeKey: 'stake_test1_session',
    loginMethod: 'wallet',
    expiresAt: '2026-12-05T00:00:00.000Z',
  };
  const adapter = vi.fn(async (config) => ({
    data: session,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }));
  const previous = axiosInstance.defaults.adapter;
  axiosInstance.defaults.adapter = adapter;
  try {
    await expect(getAuthSession()).resolves.toEqual(session);
    expect(adapter).toHaveBeenCalledOnce();
    const config = adapter.mock.calls[0][0];
    expect(config.method).toBe('get');
    expect(config.url).toBe('/auth/session');
    expect(config.withCredentials).toBe(true);
    expect(config.data).toBeUndefined();
  } finally {
    axiosInstance.defaults.adapter = previous;
  }
});
