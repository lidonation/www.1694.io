import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { AdderNotifications } from './adder-notifications';
import { VotingCenterNotices } from './voting-center-notices';

describe('AdderNotifications dependency injection', () => {
  it('injects VotingCenterNotices by explicit token (Pick<> types emit Object)', () => {
    const tokens: { index: number; param: unknown }[] =
      Reflect.getMetadata('self:paramtypes', AdderNotifications) ?? [];
    expect(tokens.some(({ param }) => param === VotingCenterNotices)).toBe(
      true,
    );
  });
});
