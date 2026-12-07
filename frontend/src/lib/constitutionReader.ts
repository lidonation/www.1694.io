import type { ConstitutionHistory } from './constitutionHistory';
import { headerDestinations } from '@/components/layout/header.types';

export const constitutionPath = headerDestinations.constitution;
export const constitutionTextId = 'the-constitution';
export const constitutionHistoryId = 'version-history';
export const constitutionGuardrailsId = 'guardrails';

export function constitutionCompareHref(from: string, to: string) {
  return `${constitutionPath}?${new URLSearchParams({ from, to })}`;
}

export function shortIdentifier(id: string) {
  return id.length > 23 ? `${id.slice(0, 15)}…${id.slice(-8)}` : id;
}

export function constitutionEpochDate(
  network: ConstitutionHistory['network'],
  epoch: number,
) {
  // Mainnet uses five days per Shelley epoch; Preview uses one day from genesis.
  const day = 86_400_000;
  return new Date(
    network === 'mainnet'
      ? Date.UTC(2020, 6, 29, 21, 44, 51) + (epoch - 208) * 5 * day
      : Date.UTC(2022, 9, 25) + epoch * day,
  );
}
