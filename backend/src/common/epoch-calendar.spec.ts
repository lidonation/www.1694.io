import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { epochCalendar } from './epoch-calendar';

describe('configured Cardano epoch calendar', () => {
  it.each([
    ['preview', 1503, '2026-12-06T00:00:00Z', 86_400_000],
    ['preview', 1504, '2026-12-07T00:00:00Z', 86_400_000],
    ['mainnet', 208, '2020-07-29T21:44:51Z', 432_000_000],
  ] as const)(
    'places %s epoch %i at its opening',
    (network, epoch, start, expectedDuration) => {
      const [anchor, duration] = epochCalendar(
        new ConfigService({ CARDANO_NETWORK: network }),
      );
      expect(duration).toBe(expectedDuration);
      expect(anchor + epoch * duration).toBe(Date.parse(start));
    },
  );
  it('never borrows a calendar for an unknown network', () => {
    expect(() =>
      epochCalendar(new ConfigService({ CARDANO_NETWORK: 'other' })),
    ).toThrow('Unknown Cardano epoch calendar');
  });
});
