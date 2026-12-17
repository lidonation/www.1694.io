import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import type { SettingsChange } from './app-settings-contract';
import { runtimeSettings, validateRuntimeValues, type RuntimeSettingValues } from './runtime-settings.contract';

const ttl = 24 * 60 * 60 * 1000;
// Preview and production pods do not share a clock; tolerate small skew.
const skew = 60 * 1000;

/** Whether production may receive this setting through promotion. */
export const productionEligible = (id: string) =>
  runtimeSettings.some((setting) => setting.id === id && setting.networks.some((net) => net === 'mainnet'));

export function exportPromotion(revision: number, diff: SettingsChange[], privatePem: string, now = Date.now()) {
  const key = createPrivateKey(privatePem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 key.');
  const payload = Buffer.from(JSON.stringify({ version: 1, source: 'preview', revision, issuedAt: now, diff }));
  return `${payload.toString('base64url')}.${sign(null, payload, key).toString('base64url')}`;
}

export function importPromotion(ticket: unknown, current: RuntimeSettingValues, publicPem: string, now = Date.now()) {
  try {
    if (typeof ticket !== 'string' || ticket.length > 8192 || !/^[\w-]+\.[\w-]+$/.test(ticket)) return null;
    const [body, signature] = ticket.split('.').map((part) => Buffer.from(part, 'base64url'));
    const key = createPublicKey(publicPem);
    if (key.asymmetricKeyType !== 'ed25519' || !verify(null, body, key, signature)) return null;
    const data = JSON.parse(body.toString('utf8'));
    if (data.version !== 1 || data.source !== 'preview' || !Number.isSafeInteger(data.revision) || data.revision < 1 ||
      !Number.isSafeInteger(data.issuedAt) || data.issuedAt > now + skew || now - data.issuedAt >= ttl || !Array.isArray(data.diff) || !data.diff.length) return null;
    const values = { ...current };
    const seen = new Set<string>();
    for (const change of data.diff) {
      const setting = typeof change?.id === 'string' ? runtimeSettings.find(({ id }) => id === change.id) : undefined;
      if (!setting || !productionEligible(setting.id) || seen.has(setting.id)) return null;
      seen.add(setting.id);
      if (change.after === null) delete values[setting.id];
      else if (typeof change.after === 'boolean') values[setting.id] = change.after;
      else return null;
    }
    if (validateRuntimeValues(values, 'mainnet').length) return null;
    return { sourceRevision: data.revision as number, values };
  } catch {
    return null;
  }
}
