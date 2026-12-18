import { bech32 } from 'bech32';
import type { VoterData } from '../../../types/api';

export type VoterHistoryRow = VoterData['delegationHistory'][number];

export const voterQueryKey = (address: string) => ['voters', address] as const;

export function shortenVoterId(id: string) {
  return id.length > 24 ? `${id.slice(0, 10)}…${id.slice(-6)}` : id;
}

export function normalizeStakeAddress(value: string): string | null {
  try {
    const hex = /^[0-9a-f]{58}$/i.test(value);
    const bytes = hex
      ? Uint8Array.from(value.match(/../g)!, (byte) => parseInt(byte, 16))
      : null;
    const decoded = bytes ? null : bech32.decode(value, 128);
    const payload = bytes ?? Uint8Array.from(bech32.fromWords(decoded!.words));
    const kind = payload[0] >> 4;
    if (payload.length !== 29 || (kind !== 14 && kind !== 15)) return null;
    const prefix = (payload[0] & 15) === 1 ? 'stake' : 'stake_test';
    if (decoded && decoded.prefix !== prefix) return null;
    return bech32.encode(prefix, bech32.toWords(payload), 128);
  } catch {
    return null;
  }
}

export function voterDate(
  value: string | undefined,
  locale: string,
): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** Provider-confirmed undelegated with a readable, empty history (#309 R6). */
export function isNeverDelegated(voterData: VoterData | undefined) {
  return (
    voterData !== undefined &&
    voterData.history_available !== false &&
    voterData.current_delegation.source === 'blockfrost' &&
    voterData.current_delegation.kind === 'none' &&
    voterData.delegationHistory.length === 0
  );
}

export function automaticTarget(id: string | undefined) {
  if (id === 'drep_always_abstain') return 'abstain';
  if (id === 'drep_always_no_confidence') return 'noConfidence';
  return null;
}

/** A CIP-19 script stake address (header type 15): a program, not one key. */
export function isScriptStakeAddress(address: string): boolean {
  try {
    return bech32.fromWords(bech32.decode(address, 128).words)[0] >> 4 === 15;
  } catch {
    return false;
  }
}
