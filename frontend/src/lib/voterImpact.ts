import { bech32 } from 'bech32';
import type { VoterGovActions } from '../../types/api';

export function impactDrepKey(id: string): string {
  try {
    const decoded = bech32.decode(id, 120);
    if (!['drep', 'drep_script'].includes(decoded.prefix)) return id;
    const bytes = bech32.fromWords(decoded.words);
    if (bytes.length !== 28 && bytes.length !== 29) return id;
    if (bytes.length === 29 && ![0x22, 0x23].includes(bytes[0])) return id;
    const kind =
      decoded.prefix === 'drep_script' ||
      (bytes.length === 29 && bytes[0] === 0x23)
        ? 'script'
        : 'key';
    const hash = bytes
      .slice(-28)
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    return `${kind}:${hash}`;
  } catch {
    return id;
  }
}
export function impactDreps(data?: VoterGovActions) {
  const dreps = new Map<
    string,
    { id: string; name: string | null; current: boolean; unconfirmed: boolean }
  >();
  for (const period of data?.periods ?? []) {
    if (period.kind !== 'drep') continue;
    const key = impactDrepKey(period.drep_id),
      old = dreps.get(key);
    dreps.set(key, {
      id: period.drep_id,
      name: period.drep_name ?? old?.name ?? null,
      current: period.is_current || Boolean(old?.current),
      unconfirmed: !period.usable || Boolean(old?.unconfirmed),
    });
  }
  for (const row of data?.summary.byDrep ?? []) {
    const key = impactDrepKey(row.drep_id),
      old = dreps.get(key);
    dreps.set(key, {
      id: old?.id ?? row.drep_id,
      name: row.drep_name ?? old?.name ?? null,
      current: row.is_current || Boolean(old?.current),
      unconfirmed: old?.unconfirmed ?? false,
    });
  }
  return [...dreps.values()];
}
export function impactPageNumber(params: URLSearchParams) {
  const value = Number(params.get('page') ?? 1);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}
export function impactHref(
  path: string,
  params: URLSearchParams,
  change: { page?: number; drep?: string },
) {
  const next = new URLSearchParams(params);
  if (change.drep !== undefined) {
    if (change.drep) next.set('drep', change.drep);
    else next.delete('drep');
    next.delete('page');
  }
  if (change.page !== undefined) {
    if (change.page === 1) next.delete('page');
    else next.set('page', String(change.page));
  }
  return next.size ? `${path}?${next}` : path;
}
