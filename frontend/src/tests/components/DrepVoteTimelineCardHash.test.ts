import { expect, test } from 'vitest';
import { governanceActionTxHash } from '@/components/atoms/DrepVoteTimelineCard';

test('links and copies the governance action transaction, not the vote transaction', () => {
  expect(
    governanceActionTxHash({
      txHash: 'vote-tx',
      proposal: { txHash: 'action-tx' },
    }),
  ).toBe('action-tx');
  expect(governanceActionTxHash({ txHash: 'legacy-action-tx' })).toBe(
    'legacy-action-tx',
  );
  expect(governanceActionTxHash({ tx_hash: 'older-alias' })).toBe(
    'older-alias',
  );
  expect(governanceActionTxHash(null)).toBeUndefined();
});
