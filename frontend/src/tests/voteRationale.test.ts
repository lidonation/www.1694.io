import { expect, test } from 'vitest';
import { votesRow } from './fixtures/votes';
import {
  rationaleEligibility,
  rationaleVoteKey,
  readRationaleReceipt,
} from '@/lib/voteRationale';
const row = () => ({ ...votesRow(3), rationale: null });
test('only an explicitly null anchor on an owned open synced vote is eligible', () => {
  expect(rationaleEligibility(row(), true)).toBeNull();
  for (const change of [
    { rationale: undefined },
    { rationale: { url: 'u', hash: 'h' } },
    { status: 'unknown' },
    { status: 'expired' },
    { vote: 'Did not vote' },
  ]) {
    expect(
      rationaleEligibility({ ...row(), ...change } as never, true),
    ).not.toBeNull();
  }
  expect(rationaleEligibility(row(), false)).not.toBeNull();
});
test('exact action transaction hash and nonzero index are mandatory, never vote hash or CIP129', () => {
  for (const index of [undefined, null, -1, 1.5, 65536])
    expect(
      rationaleEligibility(
        { ...row(), gov_action_proposal_index: index } as never,
        true,
      ),
    ).toBe('identity');
  expect(
    rationaleEligibility(
      { ...row(), proposal_tx_hash: row().gov_action_proposal_id },
      true,
    ),
  ).toBe('identity');
  expect(
    rationaleEligibility({ ...row(), gov_action_proposal_index: 7 }, true),
  ).toBeNull();
});
test('receipt identity is account, network, DRep and action, not position or voting transaction', () => {
  const scope = { stakeAddress: 'stakeA', network: 0, drepId: 'drepA' };
  expect(rationaleVoteKey(scope, row())).toBe(
    rationaleVoteKey(scope, { ...row(), vote_tx_hash: 'ff'.repeat(32) }),
  );
  expect(rationaleVoteKey(scope, row())).not.toBe(
    rationaleVoteKey({ ...scope, network: 1 }, row()),
  );
  expect(rationaleVoteKey(scope, row())).not.toBe(
    rationaleVoteKey(scope, { ...row(), gov_action_proposal_index: 4 }),
  );
});
test('stored receipts must match the receipt schema exactly or fail closed', () => {
  const valid = {
    hash: 'ef'.repeat(32),
    startedAt: 1,
    state: 'submitted',
    choice: 'Yes',
  };
  localStorage.setItem('receipt', JSON.stringify(valid));
  expect(readRationaleReceipt('receipt')).toEqual(valid);
  for (const raw of [
    'null',
    '[]',
    '"text"',
    JSON.stringify({ ...valid, text: 'not stored' }),
    JSON.stringify({ ...valid, state: 'confirmed' }),
  ]) {
    localStorage.setItem('receipt', raw);
    expect(() => readRationaleReceipt('receipt')).toThrow(
      'Invalid vote receipt',
    );
  }
  localStorage.removeItem('receipt');
  expect(readRationaleReceipt('receipt')).toBeNull();
});
