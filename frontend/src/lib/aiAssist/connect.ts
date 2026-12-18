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
  credential: z.string().min(1),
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

const RESUME_PARAM = 'rationale';

/** The page to land on after a full-page approval, reopening the rationale dialog for `resume`. */
function returnAddress(resume?: string) {
  const url = new URL(window.location.href);
  if (resume) url.searchParams.set(RESUME_PARAM, resume);
  return url.toString();
}

/** Whether the address asks to reopen this action's rationale dialog after a full-page approval. */
export function rationaleResumeRequested(actionRef: string) {
  return (
    new URL(window.location.href).searchParams.get(RESUME_PARAM) === actionRef
  );
}

export function clearRationaleResume() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(RESUME_PARAM)) return;
  url.searchParams.delete(RESUME_PARAM);
  window.history.replaceState(
    window.history.state,
    '',
    `${url.pathname}${url.search}${url.hash}`,
  );
}

/**
 * Opens the provider's approval page in a popup so the dialog and its draft stay where they are.
 * Pass `resume` (the action ref) from the rationale dialog so a blocked popup's full-page approval reopens it.
 */
export async function startAiConnect(
  provider: AiProviderId,
  role: AiRole,
  locale: string,
  credential: string,
  resume?: string,
) {
  // Opened before any await, so the browser still counts it as the person's click.
  const popup = window.open('', '_blank', 'popup,width=520,height=720');
  let saved: string | undefined;
  try {
    if (popup) popup.opener = null;
    const verifier = randomToken();
    const state = randomToken();
    const pending: Pending = {
      provider,
      role,
      credential,
      verifier,
      state,
      returnTo: returnAddress(resume),
      startedAt: Date.now(),
    };
    saved = JSON.stringify(pending);
    localStorage.setItem(STORAGE_KEY, saved);
    const url = await authorizeAiProvider(provider, {
      role,
      credential,
      callbackUrl: `${window.location.origin}${aiCallbackPath(locale, provider)}`,
      codeChallenge: await codeChallenge(verifier),
      state,
    });
    if (popup && !popup.closed) popup.location.href = url;
    else window.location.assign(url);
  } catch (error) {
    popup?.close();
    if (saved && localStorage.getItem(STORAGE_KEY) === saved)
      localStorage.removeItem(STORAGE_KEY);
    throw error;
  }
}

function takePending(
  provider: AiProviderId,
  state: string | null,
): Pending | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const pending = pendingSchema.parse(JSON.parse(raw ?? 'null'));
    const expired = Date.now() - pending.startedAt >= PENDING_MS;
    const matches = pending.provider === provider && pending.state === state;
    if (expired || matches) localStorage.removeItem(STORAGE_KEY);
    return !expired && matches ? pending : null;
  } catch {
    return null;
  }
}

function sameOrigin(url: string) {
  try {
    const target = new URL(url);
    return (
      target.protocol === window.location.protocol &&
      target.origin !== 'null' &&
      target.origin === window.location.origin
    );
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
  const pending = takePending(provider, params.get('state'));
  const returnTo =
    pending && sameOrigin(pending.returnTo) ? pending.returnTo : null;
  const code = params.get('code');
  if (!code) return { status: 'declined', returnTo };
  if (!pending) return { status: 'expired', returnTo };
  try {
    await connectAiProvider(provider, {
      role: pending.role,
      credential: pending.credential,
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
