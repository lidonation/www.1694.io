import { DELEGATION_SIZE_BANDS } from './delegation-analytics.types';
import type { DelegationSizePoint } from './delegation-analytics.types';

export interface SizeRow {
  id: string;
  addresses: number;
  lovelace: string;
}
export function sizePoint(epoch: number, rows: SizeRow[]): DelegationSizePoint {
  if (
    rows.length !== DELEGATION_SIZE_BANDS.length ||
    DELEGATION_SIZE_BANDS.some(
      (b) => rows.filter((r) => r.id === b.id).length !== 1,
    ) ||
    rows.some(
      (r) =>
        !Number.isSafeInteger(r.addresses) ||
        r.addresses < 0 ||
        !/^\d+$/.test(r.lovelace),
    )
  )
    throw new Error('Invalid size snapshot');
  const addresses = rows.reduce((n, r) => n + r.addresses, 0);
  const total = rows.reduce((n, r) => n + BigInt(r.lovelace), 0n);
  return {
    epoch,
    bands: DELEGATION_SIZE_BANDS.map((b) => {
      const row = rows.find((r) => r.id === b.id);
      return {
        ...row,
        delegatorShare: addresses ? (row.addresses / addresses) * 100 : null,
        lovelaceShare:
          total > 0n
            ? Number((BigInt(row.lovelace) * 1_000_000n) / total) / 10_000
            : null,
      };
    }),
  };
}
