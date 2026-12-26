import { expect, test } from 'vitest';
import { bareRoutePatterns } from '@/i18n/bareRoutes';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
// Recorded from api.1694.io on 26 December 2026.
import recorded from './fixtures/voterResponses.json';
import { run, siteUrl } from './runRecorded';

const { voter } = recorded;
const stakeAddress = voter.stake_address;
const lido = voter.drep_id;
const read = (answer: unknown) =>
  run('get_voter', { stakeAddress }, { [`voters/${stakeAddress}`]: answer });

test('gives the current choice and the history of a recorded voter, and nothing else', async () => {
  const { result, requests } = await read({
    ...voter,
    donor_name: 'A donor',
    delegationHistory: voter.delegationHistory.map((row) => ({
      ...row,
      donorName: 'A donor',
    })),
  });
  const current = {
    choice: 'drep',
    drepId: lido,
    name: 'lidonation',
    verified: true,
    date: '2026-12-23',
    epoch: 675,
  };
  expect(requests).toEqual([{ path: `voters/${stakeAddress}` }]);
  // Exact, so a balance, a donor name or any other field fails it.
  expect(result).toEqual({
    url: `${siteUrl}/voters/${stakeAddress}`,
    stakeAddress,
    delegation: current,
    history: [
      current,
      { choice: 'always_abstain', date: '2026-11-03', epoch: 665 },
      { ...current, date: '2025-02-26', epoch: 542 },
    ],
    historyTotal: 3,
  });
  expect(bareRoutePatterns).toContain('/voters/[voterId]');
});

test('the longest history and names stay within 1,500 characters', async () => {
  const row = {
    ...voter.delegationHistory[0],
    drep_id: `drep_script1${'q'.repeat(53)}`,
    given_name: '"\\\n\u0001'.repeat(40),
    delegation_epoch: 99_999,
  };
  const { outcome, result } = await read({
    ...voter,
    current_delegation: { ...voter.current_delegation, drep_id: row.drep_id },
    delegationHistory: Array.from({ length: 9 }, (_, index) => ({
      ...row,
      is_current: index === 0,
    })),
  });
  expect(outcome.status).toBe('ok');
  expect(result?.history).toHaveLength(4);
  expect(result?.historyTotal).toBe(9);
  expect(JSON.stringify(result).length).toBeLessThanOrEqual(
    MAX_RESULT_CHARACTERS,
  );
});

test.each([
  ['always_abstain', 'drep_always_abstain'],
  ['always_no_confidence', 'drep_always_no_confidence'],
])('%s is a choice without a DRep', async (kind, id) => {
  const { result } = await read({
    ...voter,
    current_delegation: { kind, drep_id: null, source: 'blockfrost' },
    delegationHistory: [{ drep_id: id, is_current: true }],
  });
  expect(result).toMatchObject({ history: [{ choice: kind }] });
  expect(result?.delegation).toEqual({ choice: kind });
});

test('a voter that never chose has an empty history, not an error', async () => {
  const { result } = await read({
    ...voter,
    current_delegation: { kind: 'none', drep_id: null, source: 'blockfrost' },
    delegationHistory: [],
  });
  expect(result).toMatchObject({
    delegation: { choice: 'none' },
    history: [],
    historyTotal: 0,
  });
  expect(result).not.toHaveProperty('unavailable');
});

test('names the part that could not be read instead of calling it empty', async () => {
  const noDelegation = await read({
    ...voter,
    current_delegation: { kind: 'none', drep_id: null, source: 'unavailable' },
    delegationHistory: voter.delegationHistory.map((row) => ({
      ...row,
      is_current: false,
    })),
  });
  expect(noDelegation.result).toMatchObject({
    historyTotal: 3,
    unavailable: ['delegation'],
  });
  expect(noDelegation.result).not.toHaveProperty('delegation');

  const noHistory = await read({
    ...voter,
    history_available: false,
    delegationHistory: [{ drep_id: lido, is_current: true }],
  });
  expect(noHistory.result).toMatchObject({
    delegation: { choice: 'drep', drepId: lido },
    unavailable: ['history'],
  });
  expect(noHistory.result).not.toHaveProperty('history');
  expect(noHistory.result).not.toHaveProperty('historyTotal');
});

test('tells a mistyped address, an unknown voter and an outage apart', async () => {
  expect((await read(new ToolError('invalid_input'))).outcome).toMatchObject({
    status: 'error',
    error: {
      code: 'invalid_input',
      message: expect.stringContaining('mistyped'),
    },
  });
  expect((await read(new ToolError('not_found'))).outcome).toEqual({
    status: 'not_found',
  });
  expect((await read(new ToolError('unavailable', 60))).outcome).toMatchObject({
    status: 'error',
    error: { code: 'unavailable', retryAfterSeconds: 60 },
  });
});

test.each([
  ['a DRep ID', lido, 'get_drep'],
  ['a cut address', stakeAddress.slice(0, -1), 'whole stake address'],
  ['part of a name', 'lido', 'stake address'],
])('refuses %s without a request', async (_name, value, hint) => {
  const { outcome, requests } = await run('get_voter', { stakeAddress: value });
  expect(requests).toEqual([]);
  expect(outcome).toMatchObject({
    error: { code: 'invalid_input', message: expect.stringContaining(hint) },
  });
});
