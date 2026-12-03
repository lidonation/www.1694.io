import { BadRequestException } from '@nestjs/common';
import type { EpochPeriod } from './drep-analytics.types';

/** About a year of five-day epochs. */
export const DEFAULT_PERIOD_EPOCHS = 73;
export const MAX_PERIOD_EPOCHS = 4096;
const MAX_EPOCH = 2_147_483_647;

function epoch(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_EPOCH
  )
    return value;
  if (typeof value === 'string' && /^\d{1,10}$/.test(value)) {
    const n = Number(value);
    if (n <= MAX_EPOCH) return n;
  }
  throw new BadRequestException(
    `${name} must be a non-negative integer epoch.`,
  );
}

export function analyticsPeriod(
  first: unknown,
  last: unknown,
  chainEpoch: number,
): EpochPeriod {
  const to = Math.min(epoch(last, 'to') ?? chainEpoch, chainEpoch);
  const from =
    epoch(first, 'from') ?? Math.max(0, to - DEFAULT_PERIOD_EPOCHS + 1);
  if (from > to)
    throw new BadRequestException(
      'The first epoch must be before or equal to the last epoch.',
    );
  if (to - from >= MAX_PERIOD_EPOCHS)
    throw new BadRequestException(
      `A period cannot exceed ${MAX_PERIOD_EPOCHS} epochs.`,
    );
  return { from, to };
}
