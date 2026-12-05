import { bech32 } from 'bech32';
import { DataSource } from 'typeorm';
import { DbsyncGovernanceAdapter } from './dbsync-governance.adapter';

const url = process.env.GOVERNANCE_ADAPTER_TEST_DATABASE_URL;
const integration = url ? describe : describe.skip;
const txHash = '9a'.repeat(32);
const drepHash = 'ab'.repeat(28);
const poolHash = 'bc'.repeat(28);
const encode = (prefix: string, hex: string) =>
  bech32.encode(prefix, bech32.toWords(Buffer.from(hex, 'hex')));

integration('db-sync 13.9 read SQL', () => {
  let fixture: DataSource;
  let adapter: DbsyncGovernanceAdapter;
  beforeAll(async () => {
    const target = new URL(url);
    if (
      target.hostname !== '127.0.0.1' ||
      !/^\/governance_adapter_test_\w+$/.test(target.pathname)
    ) {
      throw new Error(
        'Integration fixture requires a disposable loopback database',
      );
    }
    fixture = await new DataSource({ type: 'postgres', url }).initialize();
    await fixture.query(`
      CREATE TABLE meta (network_name text);
      CREATE TABLE block (id bigint PRIMARY KEY, epoch_no integer, slot_no bigint, time timestamp NOT NULL);
      CREATE TABLE tx (id bigint PRIMARY KEY, hash bytea UNIQUE, block_id bigint, block_index integer);
      CREATE TABLE stake_address (id bigint PRIMARY KEY, view text);
      CREATE TABLE gov_action_proposal (id bigint PRIMARY KEY, tx_id bigint, index bigint, type text, description jsonb,
        deposit numeric, return_address bigint, ratified_epoch integer, enacted_epoch integer,
        dropped_epoch integer, expired_epoch integer, expiration integer);
      CREATE TABLE voting_procedure (id bigint PRIMARY KEY, index integer, gov_action_proposal_id bigint, tx_id bigint,
        voter_role text, drep_voter bigint, pool_voter bigint, committee_voter bigint, vote text, invalid bigint);
      CREATE TABLE drep_hash (id bigint PRIMARY KEY, raw bytea, has_script boolean);
      CREATE TABLE drep_distr (hash_id bigint, epoch_no integer, amount numeric);
      CREATE TABLE pool_hash (id bigint PRIMARY KEY, hash_raw bytea);
      CREATE TABLE pool_stat (pool_hash_id bigint, epoch_no integer, voting_power numeric);
      INSERT INTO meta VALUES ('preview');
      INSERT INTO block VALUES (1, 1200, 100, (now() AT TIME ZONE 'UTC') - interval '1 minute'),
        (2, 1200, 101, now() AT TIME ZONE 'UTC');
      INSERT INTO tx VALUES (1, decode(repeat('9a',32),'hex'), 1, 0), (2, decode(repeat('ae',32),'hex'), 2, 0),
        (3, decode(repeat('be',32),'hex'), 2, 1);
      INSERT INTO stake_address VALUES (1, 'stake_test1');
      INSERT INTO gov_action_proposal VALUES (1, 1, 1, 'InfoAction', '{"tag":"InfoAction"}', 12345678901234567, 1, NULL, NULL, NULL, 1200, 1200),
        (2, 2, 0, 'NewCommittee', NULL, 100, NULL, NULL, NULL, NULL, NULL, 1205);
      INSERT INTO voting_procedure VALUES (1,0,1,1,'DRep',1,NULL,NULL,'Yes',NULL),
        (2,1,1,2,'DRep',1,NULL,NULL,'No',NULL), (3,0,1,3,'DRep',1,NULL,NULL,'Abstain',99),
        (4,1,1,3,'SPO',NULL,1,NULL,'Yes',NULL), (5,2,1,3,'ConstitutionalCommittee',NULL,NULL,1,'Abstain',NULL);
      INSERT INTO drep_hash VALUES (1,decode(repeat('ab',28),'hex'),false), (2,decode(repeat('ab',28),'hex'),true);
      INSERT INTO drep_distr VALUES (1,1198,12345678901234567),(2,1198,50),(1,1200,70);
      INSERT INTO pool_hash VALUES (1,decode(repeat('bc',28),'hex'));
      INSERT INTO pool_stat VALUES (1,1197,NULL),(1,1198,61);
    `);
    adapter = new DbsyncGovernanceAdapter({
      mode: 'dbsync',
      url,
      voteCounts: true,
    });
  });
  afterAll(async () => {
    await adapter?.onModuleDestroy();
    if (fixture?.isInitialized) await fixture.destroy();
  });

  const id = encode('gov_action', `${txHash}01`);
  it('looks up CIP-129 IDs, maps lifecycle, and ranks only valid latest votes per credential and role', async () => {
    expect(await adapter.detail(id, true)).toMatchObject({
      id,
      txHash,
      certIndex: 1,
      governanceType: 'info_action',
      expiredEpoch: 1200,
      depositLovelace: '12345678901234567',
      returnStakeAddress: 'stake_test1',
      votes: {
        drep: { no: 1 },
        spo: { yes: 1 },
        constitutional_committee: { abstain: 1 },
      },
    });
    expect((await adapter.detail(id, false))?.votes).toEqual({});
    await expect(
      adapter.detail(encode('gov_action', `${txHash}02`), true),
    ).resolves.toBeNull();
    await expect(adapter.detail(id.slice(0, -1), true)).resolves.toBeNull();
  });

  it('lists newest chain rows and preserves incumbent fuzzy-search selection in one read', async () => {
    const list = await adapter.search('', []);
    expect(list.map((item) => item.id)).toEqual([
      encode('gov_action', `${'ae'.repeat(32)}00`),
      id,
    ]);
    expect(await adapter.search(id, [])).toEqual([list[1]]);
    expect(await adapter.search('info', [list[1], list[0]])).toEqual([
      list[1],
      list[0],
    ]);
  });

  it('uses exact typed DRep credentials and SPO snapshots from completed epochs only', async () => {
    await expect(
      adapter.votingPower('drep', encode('drep', `22${drepHash}`), 1197, 1199),
    ).resolves.toEqual([
      { epoch: 1198, votingPowerLovelace: '12345678901234567' },
    ]);
    await expect(
      adapter.votingPower('drep', encode('drep', `23${drepHash}`), 1197, 1199),
    ).resolves.toEqual([{ epoch: 1198, votingPowerLovelace: '50' }]);
    await expect(
      adapter.votingPower('spo', encode('pool', poolHash), 1197, 1199),
    ).resolves.toEqual([{ epoch: 1198, votingPowerLovelace: '61' }]);
    await expect(
      adapter.votingPower('spo', encode('pool', poolHash), 1199, 1200),
    ).rejects.toMatchObject({ reason: 'incomplete' });
  });

  it('rejects wrong-network and stale data instead of returning empty rows', async () => {
    await fixture.query("UPDATE meta SET network_name='mainnet'");
    await expect(adapter.detail(id, true)).rejects.toMatchObject({
      reason: 'network',
    });
    await fixture.query(
      "UPDATE meta SET network_name='preview'; UPDATE block SET time = (now() AT TIME ZONE 'UTC') - interval '1 day'",
    );
    await expect(adapter.search('', [])).rejects.toMatchObject({
      reason: 'stale',
    });
  });
});
