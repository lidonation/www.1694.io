import { z } from 'zod';
import { settings, type Setting } from '@/lib/settings/service';
import type { Protocol } from '@/models/wallet';
import getEpochParams from '@/services/requests/getEpochParams';

const FRESH_FOR_MS = 60 * 60 * 1000;

const protocolParametersSetting: Setting<{
  value: Protocol;
  readAt: number;
} | null> = {
  key: 'server.protocolParameters',
  fallback: null,
  schema: z.object({
    value: z.custom<Protocol>((value) => !!value && typeof value === 'object'),
    readAt: z.number(),
  }),
};

let reading: Promise<Protocol> | undefined;

function refresh() {
  reading ??= getEpochParams()
    .then((value: Protocol) => {
      settings.set(protocolParametersSetting, { value, readAt: Date.now() });
      return value;
    })
    .finally(() => {
      reading = undefined;
    });
  return reading;
}

/**
 * The network parameters a transaction is built with. A copy under an hour old
 * is used at once and refreshed in the background. An older one is used only
 * when the server cannot be reached.
 */
export async function readProtocolParameters(): Promise<Protocol> {
  await settings.load();
  const saved = settings.get(protocolParametersSetting);
  if (saved && Date.now() - saved.readAt < FRESH_FOR_MS) {
    refresh().catch(() => {});
    return saved.value;
  }
  try {
    return await refresh();
  } catch (error) {
    if (saved) return saved.value;
    throw error;
  }
}
