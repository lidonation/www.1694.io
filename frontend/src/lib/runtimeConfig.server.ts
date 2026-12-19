import { CONFIGURED_NETWORK } from '@/constants/urls';
import { readPublicEnv } from '@/lib/publicEnv';
import {
  parsePublicRuntimeConfig,
  resolveRuntimeSettings,
  unavailableRuntimeConfig,
  type PublicRuntimeConfig,
  type PublicRuntimeSettingId,
  type RuntimeSettings,
} from './runtimeConfig';

const TTL_MS = 15_000;
const TIMEOUT_MS = 2_000;

let cached: { config: PublicRuntimeConfig; at: number } | undefined;
let inFlight: Promise<PublicRuntimeConfig> | undefined;

/** `env` and `degraded` already say how much the snapshot can be trusted. */
const staleStatus = (
  status: PublicRuntimeConfig['status'],
): PublicRuntimeConfig['status'] =>
  status === 'env' || status === 'degraded' ? status : 'stale';

async function fetchRuntimeConfig(): Promise<PublicRuntimeConfig> {
  const base = readPublicEnv('apiBase').replace(/\/$/, '');
  try {
    if (!base) throw new Error('Backend is not configured');
    const response = await fetch(`${base}/runtime-config`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const config = response.ok
      ? parsePublicRuntimeConfig(await response.json())
      : null;
    if (!config) throw new Error('Invalid runtime config response');
    cached = { config, at: Date.now() };
    return config;
  } catch {
    // Keep serving the last good projection, marked stale. With none, serve
    // the env baseline. Either answer is cached for the TTL, so a backend
    // outage costs one timed-out fetch per window, not one per render.
    const fallback: PublicRuntimeConfig = cached
      ? { ...cached.config, status: staleStatus(cached.config.status) }
      : unavailableRuntimeConfig;
    cached = { config: fallback, at: Date.now() };
    return fallback;
  }
}

/**
 * The backend projection, refreshed at most every 15 seconds per server
 * process, so a publish or rollback reaches renders within the backend poll
 * interval plus this TTL.
 */
export function getRuntimeConfig(): Promise<PublicRuntimeConfig> {
  if (cached && Date.now() - cached.at < TTL_MS)
    return Promise.resolve(cached.config);
  inFlight ??= fetchRuntimeConfig().finally(() => {
    inFlight = undefined;
  });
  return inFlight;
}

/** Effective public settings for this request; pass to RuntimeConfigProvider. */
export async function getRuntimeSettings(): Promise<RuntimeSettings> {
  return resolveRuntimeSettings(
    await getRuntimeConfig(),
    process.env,
    CONFIGURED_NETWORK,
  );
}

export async function isRuntimeSettingEnabled(
  id: PublicRuntimeSettingId,
): Promise<boolean> {
  return (await getRuntimeSettings()).values[id];
}

/** Test seam: forget the per-process cache. */
export function resetRuntimeConfigCache() {
  cached = undefined;
  inFlight = undefined;
}
