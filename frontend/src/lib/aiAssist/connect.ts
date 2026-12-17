import { z } from 'zod';
import {
  aiProviders,
  authorizeAiProvider,
  connectAiProvider,
  type AiProviderId,
  type AiRole,
} from '@/services/requests/aiAssist';

const STORAGE_KEY = 'voting-center-ai-connect';
const CHANNEL = 'voting-center-ai';
const PENDING_MS = 10 * 60 * 1000;

const pendingSchema = z.object({
  provider: z.enum(aiProviders),
  role: z.enum(['drep', 'committee']),
  verifier: z.string(),
  state: z.string(),
  returnTo: z.string(),
  startedAt: z.number(),
});
type Pending = z.infer<typeof pendingSchema>;

export type AiConnectEvent = { provider: AiProviderId; role: AiRole };

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/u, '');

const randomToken = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));

export async function codeChallenge(verifier: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  return base64Url(new Uint8Array(digest));
}

export const aiCallbackPath = (locale: string, provider: AiProviderId) =>
  `/${encodeURIComponent(locale)}/voting-center/connect/${provider}`;

/** Opens the provider's approval page in a popup so the dialog and its draft stay where they are. */
export async function startAiConnect(
  provider: AiProviderId,
  role: AiRole,
  locale: string,
) {
  // Opened before any await, so the browser still counts it as the person's click.
  const popup = window.open(
    '',
    'voting-center-ai-connect',
    'popup,width=520,height=720',
  );
  try {
    const verifier = randomToken();
    const state = randomToken();
    const pending: Pending = {
      provider,
      role,
      verifier,
      state,
      returnTo: window.location.href,
      startedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
    const url = await authorizeAiProvider(provider, {
      role,
      callbackUrl: `${window.location.origin}${aiCallbackPath(locale, provider)}`,
      codeChallenge: await codeChallenge(verifier),
      state,
    });
    if (popup && !popup.closed) popup.location.href = url;
    else window.location.assign(url);
  } catch (error) {
    popup?.close();
    localStorage.removeItem(STORAGE_KEY);
    throw error;
  }
}

function takePending(): Pending | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_KEY);
  try {
    const pending = pendingSchema.parse(JSON.parse(raw ?? 'null'));
    return Date.now() - pending.startedAt < PENDING_MS ? pending : null;
  } catch {
    return null;
  }
}

function sameOrigin(url: string) {
  try {
    return new URL(url).origin === window.location.origin;
  } catch {
    return false;
  }
}

export type AiConnectResult =
  | { status: 'connected'; returnTo: string }
  | { status: 'declined' | 'expired' | 'failed'; returnTo: string | null };

/** Completes the approval on the callback page; the code is single use, so this runs once. */
export async function finishAiConnect(
  provider: AiProviderId,
  params: URLSearchParams,
): Promise<AiConnectResult> {
  const pending = takePending();
  const returnTo =
    pending && sameOrigin(pending.returnTo) ? pending.returnTo : null;
  const code = params.get('code');
  if (!code) return { status: 'declined', returnTo };
  if (
    !pending ||
    pending.provider !== provider ||
    params.get('state') !== pending.state
  )
    return { status: 'expired', returnTo };
  try {
    await connectAiProvider(provider, {
      role: pending.role,
      code,
      codeVerifier: pending.verifier,
    });
  } catch {
    return { status: 'failed', returnTo };
  }
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({
      provider,
      role: pending.role,
    } satisfies AiConnectEvent);
    channel.close();
  }
  return { status: 'connected', returnTo: returnTo ?? '/' };
}

export function onAiConnected(listener: (event: AiConnectEvent) => void) {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<AiConnectEvent>) =>
    listener(event.data);
  return () => channel.close();
}
