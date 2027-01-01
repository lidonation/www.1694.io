import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

/** Also bound to PostgreSQL as one numeric array: [epoch zero UTC, epoch length], in milliseconds. */
export type EpochCalendar = readonly [anchorMs: number, durationMs: number];
export const MAINNET_CALENDAR: EpochCalendar = [
  Date.parse('2017-09-23T21:44:51Z'),
  432_000_000,
];
/** The Chang upgrade took effect with this epoch: governance began, and MIR certificates ended. */
export const MAINNET_CHANG_EPOCH = 507;
export const PREVIEW_CALENDAR: EpochCalendar = [
  Date.parse('2022-10-25T00:00:00Z'),
  86_400_000,
];

export function epochCalendar(config: ConfigService): EpochCalendar {
  const network = config.get<string>('CARDANO_NETWORK');
  const base =
    network === 'preview'
      ? PREVIEW_CALENDAR
      : network === 'mainnet'
        ? MAINNET_CALENDAR
        : null;
  if (!base)
    throw new ServiceUnavailableException('Unknown Cardano epoch calendar');
  const override = config.get<string>('CARDANO_EPOCH_ANCHOR_MS');
  if (!override) return base;
  if (!/^\d+$/.test(override) || !Number.isSafeInteger(Number(override)))
    throw new ServiceUnavailableException('Invalid epoch anchor');
  return [Number(override), base[1]];
}

/** For events with only a timestamp. Always prefer a chain-provided block epoch. */
export const epochAtSql = (timestamp: string, calendar: `$${number}`) =>
  `floor((extract(epoch FROM ${timestamp})*1000 - (${calendar}::numeric[])[1])/(${calendar}::numeric[])[2])::integer`;
