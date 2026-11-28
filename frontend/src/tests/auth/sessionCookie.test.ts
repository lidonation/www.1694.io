import { expect, test, vi } from 'vitest';
import axiosInstance from '@/services/axiosInstance';
import { initializeAuthentication } from '@/auth/initAuth';
import { logoutSession } from '@/services/requests/authSession';

vi.mock('@/lib/indexedDb', () => ({
  deleteItemFromIndexedDB: vi.fn(async () => undefined),
}));

test('sends cookie credentials without reading or attaching the legacy token', async () => {
  localStorage.setItem('loginToken1694', 'old-local');
  sessionStorage.setItem('loginToken1694', 'old-session');
  const adapter = vi.fn(async (config) => ({
    data: {},
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }));
  await axiosInstance.get('/auth/session', { adapter });
  const config = adapter.mock.calls[0][0];
  expect(config.withCredentials).toBe(true);
  expect(config.headers.has('Authorization-1694')).toBe(false);
  initializeAuthentication();
  expect(localStorage.getItem('loginToken1694')).toBeNull();
  expect(sessionStorage.getItem('loginToken1694')).toBeNull();
});

test('logout bypasses unrelated browser credentials when storage is blocked', async () => {
  const adapter = vi.fn(async (config) => ({
    data: { success: true },
    status: 201,
    statusText: 'Created',
    headers: {},
    config,
  }));
  const previous = axiosInstance.defaults.adapter;
  axiosInstance.defaults.adapter = adapter;
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('Storage disabled', 'SecurityError');
  });
  try {
    await logoutSession();
    expect(adapter).toHaveBeenCalledOnce();
    expect(adapter.mock.calls[0][0].headers.has('Authorization')).toBe(false);
    expect(adapter.mock.calls[0][0].withCredentials).toBe(true);
  } finally {
    read.mockRestore();
    axiosInstance.defaults.adapter = previous;
  }
});
