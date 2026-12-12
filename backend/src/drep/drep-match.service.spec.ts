import { DataSource } from 'typeorm';
import { Cip179Surveys1796425200000 } from '../migrations/1796425200000-Cip179Surveys';
import { bech32 } from 'bech32';
import { expect, it, vi } from 'vitest';
import { canonicalActionId } from '../governance/action-id';
import { DrepMatchService } from './drep-match.service';

const stake = bech32.encode(
  'stake_test',
  bech32.toWords(Buffer.from(`e0${'aa'.repeat(28)}`, 'hex')),
);
const hash = 'bb'.repeat(32);
const actions = Array.from({ length: 26 }, (_, index) => ({
  id: `action-${index}`,
  action: `${hash}#${index}`,
  expiry: 10,
  hash,
  index,
  slot: '30',
  answers: [{ tag: 1, question: 0, option: index % 3 }],
}));
function fixture(source?: DataSource, count = 6) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('cip179_index_state'))
      return [{ slot: '40', block_hash: hash }];
    if (sql.includes('cip179_responses')) return actions.slice(0, count);
    return actions.slice(0, count).map(({ index }) => ({
      tx_hash: hash,
      survey_index: index,
      end_epoch: 10,
      eligible_roles: [3],
      question_index: 0,
      options: ['Yes', 'No', 'Abstain'],
    }));
  });
  const db = {
    transaction: (
      _: string,
      callback: (manager: { query: typeof query }) => unknown,
    ) => callback({ query }),
  };
  const getLatestBlock = vi
    .fn()
    .mockResolvedValue({ hash: 'cc'.repeat(32), slot: 45, epoch: 5 });
  const getBlock = vi.fn().mockResolvedValue({ hash, slot: 40, epoch: 5 });
  const readGatewayGovernance = vi.fn(
    (
      _: string,
      { ids }: { ids?: string },
    ): Promise<{
      block_height: number;
      slot: number;
      next_cursor: string | null | undefined;
      data: { proposal_id: string; voter: string; vote: string }[];
    }> =>
      Promise.resolve({
        block_height: 1,
        slot: 45,
        next_cursor: null,
        data: (ids ?? '')
          .split(',')
          .filter(Boolean)
          .flatMap((action) => {
            const index = Number(action.split('#')[1]);
            const proposal_id = canonicalActionId(action);
            const choice = ['yes', 'no', 'abstain'][index % 3];
            return [
              { proposal_id, voter: 'a', vote: choice },
              { proposal_id, voter: 'b', vote: 'yes' },
              ...(index < 3 ? [{ proposal_id, voter: 'c', vote: 'no' }] : []),
            ];
          }),
      }),
  );
  return {
    query,
    getBlock,
    readGatewayGovernance,
    service: new DrepMatchService(source ?? (db as never), {
      readGatewayGovernance,
      getLatestBlock,
      getBlock,
    } as never),
  };
}

it('preserves the six-signal fixture scores, including Abstain', async () => {
  const { query, service } = fixture();
  expect(await service.read(stake)).toEqual(
    new Map([
      ['a', { percentage: 100, matchedActions: 6, sharedActions: 6 }],
      ['b', { percentage: 33, matchedActions: 2, sharedActions: 6 }],
      ['c', { percentage: null, matchedActions: 1, sharedActions: 3 }],
    ]),
  );
  expect(query).toHaveBeenNthCalledWith(2, expect.any(String), [
    'aa'.repeat(28),
    0,
    3,
  ]);
});

it('does not fetch votes if the CIP-179 cursor is no longer canonical', async () => {
  const { getBlock, readGatewayGovernance, service } = fixture();
  getBlock.mockRejectedValue(new Error('404'));
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
  expect(readGatewayGovernance).not.toHaveBeenCalled();
});

it('does not fetch votes if the cursor block sits at another slot', async () => {
  const { getBlock, readGatewayGovernance, service } = fixture();
  getBlock.mockResolvedValue({ hash, slot: 41, epoch: 5 });
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
  expect(readGatewayGovernance).not.toHaveBeenCalled();
});

it('reads ten answered actions in one compact call', async () => {
  const { readGatewayGovernance, service } = fixture(undefined, 10);
  expect((await service.read(stake))?.get('a')).toEqual({
    percentage: 100,
    matchedActions: 10,
    sharedActions: 10,
  });
  expect(readGatewayGovernance).toHaveBeenCalledExactlyOnceWith(
    'votes/latest',
    {
      ids: actions
        .slice(0, 10)
        .map(({ action }) => action)
        .join(','),
    },
    expect.any(AbortSignal),
  );
});

it('does not request votes for an empty answer set', async () => {
  const { readGatewayGovernance, service } = fixture(undefined, 0);
  await expect(service.read(stake)).resolves.toBeUndefined();
  expect(readGatewayGovernance).not.toHaveBeenCalled();
});

it('keeps all answers beyond the gateway limit of 25', async () => {
  const { readGatewayGovernance, service } = fixture(undefined, 26);
  expect((await service.read(stake))?.get('a')?.sharedActions).toBe(26);
  expect(
    readGatewayGovernance.mock.calls.map(([, { ids }]) => ids?.split(',')),
  ).toEqual([
    actions.slice(0, 25).map(({ action }) => action),
    [actions[25].action],
  ]);
});

it('reads the vote batches concurrently, not one round trip after another', async () => {
  const { readGatewayGovernance, service } = fixture(undefined, 26);
  const read = readGatewayGovernance.getMockImplementation();
  let inFlight = 0;
  let peak = 0;
  readGatewayGovernance.mockImplementation(async (...args) => {
    peak = Math.max(peak, ++inFlight);
    await new Promise((resolve) => setTimeout(resolve, 0));
    inFlight--;
    return read(...args);
  });
  expect((await service.read(stake))?.get('a')?.sharedActions).toBe(26);
  expect(peak).toBe(2);
});

it.each([
  { slot: 46, block_height: 1 },
  { slot: 45, block_height: 2 },
])('refuses a second batch at a different chain point: %j', async (point) => {
  const { readGatewayGovernance, service } = fixture(undefined, 26);
  const empty = { next_cursor: null, data: [] };
  readGatewayGovernance
    .mockResolvedValueOnce({ ...empty, slot: 45, block_height: 1 })
    .mockResolvedValueOnce({ ...empty, ...point });
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
  expect(readGatewayGovernance).toHaveBeenCalledTimes(2);
});

it.each([
  { slot: 39, next_cursor: null },
  { slot: 45, next_cursor: 'unexpected' },
  { slot: 45, next_cursor: undefined },
])('rejects a stale or incomplete vote response: %j', async (envelope) => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockResolvedValue({
    block_height: 1,
    data: [],
    ...envelope,
  });
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
  expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
});

const countedVote = {
  proposal_id: canonicalActionId(actions[0].action),
  voter: 'a',
  vote: 'yes',
};
it.each([
  {
    reason: 'unrequested action',
    rows: [
      { ...countedVote, proposal_id: canonicalActionId(actions[6].action) },
    ],
  },
  { reason: 'duplicate vote', rows: [countedVote, countedVote] },
  { reason: 'invalid choice', rows: [{ ...countedVote, vote: 'invalid' }] },
])('rejects invalid compact vote data: $reason', async ({ rows }) => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockResolvedValue({
    block_height: 1,
    slot: 45,
    next_cursor: null,
    data: rows,
  });
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
});

it('returns no scores when the answered actions have no counted votes', async () => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockResolvedValue({
    block_height: 1,
    slot: 45,
    next_cursor: null,
    data: [],
  });
  await expect(service.read(stake)).resolves.toEqual(new Map());
});

it('does not fall back to vote history when the compact route is unavailable', async () => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockRejectedValue(new Error('unavailable'));
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
  expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
});

const databaseUrl = process.env.METRICS_TEST_DATABASE_URL;
it.skipIf(!databaseUrl)(
  'uses the CIP-179 SQL to score a fixture delegator across three DReps',
  async () => {
    const schema = `match590_${process.pid}`;
    const scoped = new URL(databaseUrl);
    scoped.searchParams.set('options', `-csearch_path=${schema}`);
    const db = await new DataSource({
      type: 'postgres',
      url: scoped.toString(),
    }).initialize();
    const runner = db.createQueryRunner();
    try {
      await runner.query(`CREATE SCHEMA ${schema}`);
      await new Cip179Surveys1796425200000().up(runner);
      await runner.query(`
      CREATE TABLE proposals(id text, tx_hash text, cert_index integer, expiration_epoch integer);
      CREATE TABLE voting_center_survey_pin(proposal_id text, survey_tx_hash text, survey_index integer);
      CREATE TABLE voting_center_survey_definition(proposal_id text, tx_hash text, survey_index integer);
      INSERT INTO cip179_index_state(id,tx_id,slot,block_hash) VALUES (1,1,40,repeat('bb',32));
      INSERT INTO proposals SELECT 'action-' || i,repeat('bb',32),i,10 FROM generate_series(0,5) i;
      INSERT INTO cip179_action_links (proposal_id,action_tx_hash,action_index,survey_tx_hash,survey_index,valid)
        SELECT id,tx_hash,cert_index,tx_hash,cert_index,true FROM proposals;
      INSERT INTO cip179_surveys(tx_hash,survey_index,slot,block_hash,tx_index,epoch,spec_version,eligible_roles,end_epoch,submission_mode,valid)
        SELECT tx_hash,cert_index,20,tx_hash,1,5,5,ARRAY[3],10,0,true FROM proposals;
      INSERT INTO cip179_questions VALUES
        ${[0, 1, 2, 3, 4, 5].map((i) => `(repeat('bb',32),${i},0,5,1,'Your vote',true,ARRAY['Yes','No','Abstain'],3,'{}')`).join(',')};
      INSERT INTO cip179_responses (tx_hash,response_index,slot,block_hash,tx_index,epoch,survey_tx_hash,survey_index,role,credential_kind,credential_hash,answers,counted,proof)
        SELECT repeat('cc',32),cert_index,30,tx_hash,1,5,tx_hash,cert_index,3,0,repeat('aa',28),
          jsonb_build_array(jsonb_build_object('tag',1,'question',0,'option',cert_index % 3)),true,'required_signers' FROM proposals;
      INSERT INTO cip179_responses (tx_hash,response_index,slot,block_hash,tx_index,epoch,survey_tx_hash,survey_index,role,credential_kind,credential_hash,answers,counted,proof)
        VALUES (repeat('dd',32),1,31,repeat('bb',32),1,5,repeat('bb',32),0,3,0,repeat('ee',28),'[{"tag":1,"question":0,"option":1}]',true,'required_signers');
    `);
      expect(await fixture(db).service.read(stake)).toEqual(
        new Map([
          ['a', { percentage: 100, matchedActions: 6, sharedActions: 6 }],
          ['b', { percentage: 33, matchedActions: 2, sharedActions: 6 }],
          ['c', { percentage: null, matchedActions: 1, sharedActions: 3 }],
        ]),
      );
    } finally {
      await runner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await runner.release();
      await db.destroy();
    }
  },
);
