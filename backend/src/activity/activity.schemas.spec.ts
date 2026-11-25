import { describe, it, expect } from 'vitest';
import { activityQuerySchema, activityHeadSchema } from './activity.schemas';
import { encodeActivityCursor, decodeActivityCursor } from './activity.cursor';

describe('activity request contract', () => {
  it('defaults to seven raw events and clamps oversized limits', () => {
    expect(activityQuerySchema.parse({})).toMatchObject({
      limit: 7,
      groupSmallDelegations: false,
      loadDirection: 'older',
    });
    expect(activityQuerySchema.parse({ limit: '1000' }).limit).toBe(100);
  });
  it.each([
    { limit: '0' },
    { limit: '1.5' },
    { limit: ['7', '8'] },
    { minDelegationAda: '-1' },
    { minDelegationAda: 'NaN' },
    { minDelegationAda: '0.0000001' },
    { minDelegationAda: '1e3' },
    { groupSmallDelegations: 'yes' },
    { loadDirection: 'sideways' },
    { cursor: 'bad' },
    { cursor: 'x', at: 'y' },
  ])('rejects malformed input %j', (input) => {
    expect(activityQuerySchema.safeParse(input).success).toBe(false);
  });
  it('normalizes amount without losing lovelace precision', () => {
    expect(
      activityQuerySchema.parse({ minDelegationAda: '500.000000' })
        .minDelegationAda,
    ).toBe('500000000');
    expect(
      activityQuerySchema.parse({ minDelegationAda: '0.000001' })
        .minDelegationAda,
    ).toBe('1');
  });
  it('requires a head cursor', () =>
    expect(activityHeadSchema.safeParse({}).success).toBe(false));
  it('roundtrips microseconds and rejects corrupt/incompatible cursors', () => {
    const position = {
      time: '1795600000000001',
      kind: 'vote' as const,
      id: '123',
    };
    const scope = 'raw:all';
    const token = encodeActivityCursor(position, scope);
    expect(decodeActivityCursor(token, scope)).toEqual(position);
    expect(() => decodeActivityCursor(token, 'grouped:all')).toThrow();
    for (const bad of [
      token + '=',
      token + '!',
      '',
      Buffer.from('{}').toString('base64url'),
      encodeActivityCursor({ ...position, time: '1e9' }, scope),
    ]) {
      expect(() => decodeActivityCursor(bad, scope)).toThrow();
    }
  });
});
