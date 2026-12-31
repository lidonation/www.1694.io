import { AxiosError, type AxiosResponse } from 'axios';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  connectBrowser,
  disconnectBrowser,
  pushSupport,
  testBrowser,
  withThisBrowser,
} from '@/hooks/browserPush';
import type { GovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const session = { role: 'drep', credential: 'owner-a' } as GovernanceSession;
const identity = { role: 'drep', credential: 'owner-a' };
const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
const device = createHash('sha256').update(endpoint).digest('hex');
const publicKey = Buffer.alloc(65, 4).toString('base64url');
const subscription = (key = publicKey) => ({
  endpoint,
  options: {
    applicationServerKey: new Uint8Array(Buffer.from(key, 'base64url')).buffer,
  },
  toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
  unsubscribe: vi.fn(() => Promise.resolve(true)),
});
const manager = { getSubscription: vi.fn(), subscribe: vi.fn() };
const registration = { pushManager: manager };
const container = {
  register: vi.fn(() => Promise.resolve(registration)),
  getRegistration: vi.fn(() => Promise.resolve(registration)),
  ready: Promise.resolve(registration),
};
const requestPermission = vi.fn();

function browser(values: object = {}) {
  vi.stubGlobal('navigator', {
    userAgent: 'Chrome',
    platform: 'MacIntel',
    maxTouchPoints: 0,
    serviceWorker: container,
    ...values,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  browser();
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { requestPermission });
  requestPermission.mockResolvedValue('granted');
  manager.getSubscription.mockResolvedValue(null);
  manager.subscribe.mockResolvedValue(subscription());
  vi.mocked(axiosInstance.post).mockResolvedValue({ data: {} });
});
afterEach(() => vi.unstubAllGlobals());

test('knows where push works, needs installing first, or does not exist', () => {
  expect(pushSupport()).toBe('ready');
  vi.stubGlobal('PushManager', undefined);
  expect(pushSupport()).toBe('unsupported');
  browser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' });
  expect(pushSupport()).toBe('install');
  // iPadOS reports itself as a Mac with a touch screen.
  browser({ maxTouchPoints: 5 });
  expect(pushSupport()).toBe('install');
});

test('asks for permission first, then subscribes and stores the browser', async () => {
  await connectBrowser(session, publicKey, 'de');
  expect(requestPermission.mock.invocationCallOrder[0]).toBeLessThan(
    container.register.mock.invocationCallOrder[0],
  );
  expect(container.register).toHaveBeenCalledWith('/push-worker.js');
  const [options] = manager.subscribe.mock.calls[0];
  expect(options.userVisibleOnly).toBe(true);
  expect(Buffer.from(options.applicationServerKey).toString('base64url')).toBe(
    publicKey,
  );
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/push/browser/connect',
    {
      ...identity,
      locale: 'de',
      subscription: { endpoint, keys: { p256dh: 'p', auth: 'a' } },
    },
  );
});

test.each([
  ['denied', 'blocked'],
  ['default', 'dismissed'],
])('stops when permission is %s', async (permission, reason) => {
  requestPermission.mockResolvedValue(permission);
  await expect(connectBrowser(session, publicKey, 'en')).rejects.toMatchObject({
    reason,
  });
  expect(container.register).not.toHaveBeenCalled();
  expect(axiosInstance.post).not.toHaveBeenCalled();
});

test('reports a browser whose push service refuses it', async () => {
  manager.subscribe.mockRejectedValue(new Error('push service error'));
  await expect(connectBrowser(session, publicKey, 'en')).rejects.toMatchObject({
    reason: 'refused',
  });
});

test('replaces a subscription made with an older key, and keeps a current one', async () => {
  const current = subscription();
  manager.getSubscription.mockResolvedValue(current);
  await connectBrowser(session, publicKey, 'en');
  expect(current.unsubscribe).not.toHaveBeenCalled();
  const old = subscription(Buffer.alloc(65, 9).toString('base64url'));
  manager.getSubscription.mockResolvedValue(old);
  await connectBrowser(session, publicKey, 'en');
  expect(old.unsubscribe).toHaveBeenCalled();
});

test('drops a subscription the push service no longer accepts', async () => {
  const dead = subscription();
  manager.getSubscription.mockResolvedValue(dead);
  const refusal = new AxiosError('refused', undefined, undefined, undefined, {
    status: 422,
  } as AxiosResponse);
  vi.mocked(axiosInstance.post).mockRejectedValue(refusal);
  await expect(connectBrowser(session, publicKey, 'en')).rejects.toBe(refusal);
  expect(dead.unsubscribe).toHaveBeenCalled();
});

test('tells this browser apart from the others', async () => {
  const status = { devices: [device, 'other'] };
  expect(await withThisBrowser(status)).toMatchObject({
    here: false,
    elsewhere: 2,
  });
  manager.getSubscription.mockResolvedValue(subscription());
  expect(await withThisBrowser(status)).toMatchObject({
    here: true,
    elsewhere: 1,
  });
  // Every visitor has the worker; without a subscription it is not connected.
  manager.getSubscription.mockResolvedValue(null);
  expect(container.getRegistration).toHaveBeenCalledWith('/push-worker.js');
  expect(await withThisBrowser(status)).toMatchObject({ here: false });
  browser({ serviceWorker: undefined });
  expect(await withThisBrowser(status)).toMatchObject({ here: false });
});

test('tests and disconnects this browser without ending its subscription', async () => {
  const current = subscription();
  manager.getSubscription.mockResolvedValue(current);
  await testBrowser(session);
  await disconnectBrowser(session);
  expect(vi.mocked(axiosInstance.post).mock.calls).toEqual([
    ['/voting-center/push/browser/test', { ...identity, device }],
    ['/voting-center/push/browser/disconnect', { ...identity, device }],
  ]);
  // Another role may still use it.
  expect(current.unsubscribe).not.toHaveBeenCalled();
});
