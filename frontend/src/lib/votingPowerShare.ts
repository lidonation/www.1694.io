import type {
  VotingPowerAmount,
  VotingPowerSharePrecision,
} from './votingPowerShare.types';

export function votingPowerShare(
  value: VotingPowerAmount,
  total: VotingPowerAmount,
  locale: string,
  precision: VotingPowerSharePrecision,
): string {
  const valid = (amount: VotingPowerAmount) =>
    amount !== null &&
    amount !== undefined &&
    (typeof amount !== 'string' ||
      /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(amount)) &&
    Number.isFinite(Number(amount)) &&
    Number(amount) >= 0;
  if (!valid(value) || !valid(total) || Number(total) <= 0) return '—';
  const ratio = Number(value) / Number(total);
  if (!Number.isFinite(ratio)) return '—';
  const digits = precision === 'delegator' || ratio < 0.1 ? 2 : 1;
  const format = (number: number, decimals: number) =>
    new Intl.NumberFormat(locale, {
      style: 'percent',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(number);
  if (ratio > 0 && ratio < 0.0001) return `<${format(0.0001, 2)}`;
  return format(ratio, ratio === 0 && precision === 'directory' ? 0 : digits);
}
