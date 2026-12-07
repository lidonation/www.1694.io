import { DataSource } from 'typeorm';
import { Cip179Surveys1796425200000 } from '../migrations/1796425200000-Cip179Surveys';
import { bech32 } from 'bech32';
import { expect, it, vi } from 'vitest';
import { DrepMatchService } from './drep-match.service';

const stake = bech32.encode(
  'stake_test',
  bech32.toWords(Buffer.from(`e0${'aa'.repeat(28)}`, 'hex')),
);
const hash = 'bb'.repeat(32);
const actions = Array.from({ length: 6 }, (_, index) => ({
  id: `action-${index}`,
  action: `${hash}#${index}`,
  expiry: 10,
  hash,
  index,
  slot: '30',
  answers: [{ tag: 1, question: 0, option: index % 3 }],
}));
function fixture(source?: DataSource) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('cip179_index_state'))
      return [{ slot: '40', block_hash: hash }];
    if (sql.includes('cip179_responses')) return actions;
    return actions.map(({ index }) => ({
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
    async (
      _: string,
      { proposal, after }: { proposal: string; after?: string },
    ) => {
      const index = Number(proposal.split('-').at(-1));
      const choice = ['yes', 'no', 'abstain'][index % 3];
      const row = (voter: string, vote: string, counted = true) => ({
        proposal_id: proposal,
        voter_role: 'drep',
        voter,
        vote,
        counted,
      });
      return after
        ? { block_height: 1, slot: 45, data: index < 3 ? [row('c', 'no')] : [] }
        : {
            block_height: 1,
            slot: 45,
            next_cursor: 'next',
            data: [row('a', 'no', false), row('a', choice), row('b', 'yes')],
          };
    },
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

it('joins six signals across vote pages, excludes superseded votes and counts Abstain', async () => {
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

it('refuses partial rankings on a vote snapshot change', async () => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockResolvedValueOnce({
    block_height: 2,
    slot: 46,
    next_cursor: 'other',
    data: [],
  });
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
});

it('rejects different chain points across actions even without pagination', async () => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockImplementation(async (_, { proposal }) => ({
    block_height: proposal.endsWith('-0') ? 1 : 2,
    slot: proposal.endsWith('-0') ? 45 : 46,
    data: [],
  }));
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
});

it('rejects a gateway snapshot older than the verified signal cursor', async () => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockResolvedValue({
    block_height: 1,
    slot: 39,
    data: [],
  });
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
});

it('rejects a slot change even when block height stays unchanged', async () => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockImplementation(async (_, { after }) => ({
    block_height: 1,
    slot: after ? 46 : 45,
    next_cursor: after ? undefined : 'next',
    data: [],
  }));
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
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
