import type { GovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';
import { WORKER } from '@/lib/appWorker';
import { responseStatus } from '@/services/requests/votingCenter';
import { sessionBody, settingBody } from './notificationSession';

const PATH = '/voting-center/push/browser';

/** Why the browser itself did not connect; the API's refusals keep their HTTP status. */
export type BrowserPushReason = 'blocked' | 'dismissed' | 'refused';
export class BrowserPushError extends Error {
  constructor(readonly reason: BrowserPushReason) {
    super(`Browser push ${reason}`);
  }
}

/** `install`: iOS and iPadOS support push only for a site opened from the Home Screen. */
export function pushSupport(): 'ready' | 'install' | 'unsupported' {
  if (
    navigator.serviceWorker &&
    window.PushManager !== undefined &&
    window.Notification !== undefined
  )
    return 'ready';
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return apple ? 'install' : 'unsupported';
}

const bytes = (base64url: string) =>
  Uint8Array.from(
    atob(base64url.replaceAll('-', '+').replaceAll('_', '/')),
    (character) => character.charCodeAt(0),
  );

const sameKey = (held: ArrayBuffer | null | undefined, key: Uint8Array) => {
  const current = new Uint8Array(held ?? new ArrayBuffer(0));
  return (
    current.length === key.length && current.every((byte, i) => byte === key[i])
  );
};

/** The ID the API gives this browser: the SHA-256 of its push address. */
async function thisDevice(): Promise<string | null> {
  const registration = await navigator.serviceWorker?.getRegistration(WORKER);
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return null;
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(subscription.endpoint),
  );
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/** Adds whether this browser is among the connected ones, and how many others are. */
export async function withThisBrowser<T extends { devices?: string[] }>(
  status: T,
) {
  const devices = status.devices ?? [];
  const device = await thisDevice().catch(() => null);
  const here = device !== null && devices.includes(device);
  return { ...status, here, elsewhere: devices.length - (here ? 1 : 0) };
}

async function subscribe(publicKey: string) {
  try {
    await navigator.serviceWorker.register(WORKER);
    const { pushManager } = await navigator.serviceWorker.ready;
    const key = bytes(publicKey);
    const held = await pushManager.getSubscription();
    if (held && sameKey(held.options.applicationServerKey, key)) return held;
    await held?.unsubscribe();
    return await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
  } catch {
    throw new BrowserPushError('refused');
  }
}

/** Call straight from a click: Safari and Firefox only ask for permission then. */
export async function connectBrowser(
  session: GovernanceSession,
  publicKey: string,
  locale: string,
) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted')
    throw new BrowserPushError(
      permission === 'denied' ? 'blocked' : 'dismissed',
    );
  const subscription = await subscribe(publicKey);
  const { endpoint, keys } = subscription.toJSON();
  try {
    await axiosInstance.post(`${PATH}/connect`, {
      ...settingBody(session, locale),
      subscription: { endpoint, keys },
    });
  } catch (cause) {
    // Its push service no longer accepts it, so the next attempt needs a new one.
    if (responseStatus(cause) === 422) await subscription.unsubscribe();
    throw cause;
  }
}

export async function testBrowser(session: GovernanceSession) {
  return axiosInstance.post<{ delivered: boolean }>(`${PATH}/test`, {
    ...sessionBody(session),
    device: await thisDevice(),
  });
}

/** Only the API forgets this browser: another role may use the same subscription. */
export async function disconnectBrowser(session: GovernanceSession) {
  await axiosInstance.post(`${PATH}/disconnect`, {
    ...sessionBody(session),
    device: await thisDevice(),
  });
}
