import { describe, expect, it } from 'vitest';
import { actionStatus } from './gateway-actions';
import { timelineVoteReferenceSql } from './timeline.queries';

const EPOCHS = {
  enacted_epoch: 649,
  ratified_epoch: 648,
  expired_epoch: 646,
  dropped_epoch: 647,
};

describe('timelineVoteReferenceSql', () => {
  it('checks the recorded epochs in the order of actionStatus()', () => {
    const branches = [
      ...timelineVoteReferenceSql('$1').matchAll(
        /WHEN v\.(\w+) IS NOT NULL THEN '(\w+)'/g,
      ),
    ].map(([, column, status]) => ({ column, status }));
    expect(branches.map(({ column }) => column).sort()).toEqual(
      Object.keys(EPOCHS).sort(),
    );

    // With every epoch recorded, clear the winning one until none is left.
    const action: Record<keyof typeof EPOCHS, number | null> = { ...EPOCHS };
    for (const { column, status } of branches) {
      expect(actionStatus({ ...action, expiration: null }, 650)).toBe(status);
      action[column as keyof typeof EPOCHS] = null;
    }
  });
});
