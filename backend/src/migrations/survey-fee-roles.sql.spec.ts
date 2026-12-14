import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { expect, test } from 'vitest';
import { FeeStore } from '../voting-center-fees/fee-store';
import { VotingCenterFees1796425300000 } from './1796425300000-VotingCenterFees';
import { RoleVoteSigning1796426200000 } from './1796426200000-RoleVoteSigning';
import { SurveyFeeRoles1797000800000 } from './1797000800000-SurveyFeeRoles';

const url = process.env.VOTING_FEE_TEST_DATABASE_URL;
test.skipIf(!url)(
  'stores survey fees without granting a second quota or allowing unknown roles',
  async () => {
    const schema = `test_survey_fees_${randomUUID().replaceAll('-', '')}`;
    const db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    const migration = new SurveyFeeRoles1797000800000();
    const insert = (role: string, mode: string, credential = 'fixture') =>
      runner.query(
        `INSERT INTO voting_center_fee_transaction
     (tx_hash, role, credential, mode, state, unsigned_tx, expires_slot, wallet_signers, fee_inputs)
     VALUES ($1, $2, $3, $4, 'confirmed', '', 0, '{}', '{}')`,
        [randomUUID(), role, credential, mode],
      );
    try {
      await runner.query(`CREATE SCHEMA ${schema}`);
      await new VotingCenterFees1796425300000().up(runner);
      await new RoleVoteSigning1796426200000().up(runner);
      await expect(insert('keyholder', 'self-pay')).rejects.toMatchObject({
        code: '23514',
      });
      await migration.up(runner);
      await insert('keyholder', 'self-pay');
      await insert('stakeholder', 'sponsored');
      await insert('delegator', 'sponsored');
      await insert('stakeholder', 'self-pay');
      await insert('delegator', 'sponsored', 'another-stake-key');
      await expect(insert('unknown', 'self-pay')).rejects.toMatchObject({
        code: '23514',
      });
      await expect(insert('keyholder', 'sponsored')).rejects.toMatchObject({
        code: '23514',
      });
      const store = new FeeStore(db, {} as never, {} as never);
      for (const role of ['stakeholder', 'delegator'] as const)
        await expect(
          store.quota({ role, credential: 'fixture' }),
        ).resolves.toBe(2);
      await expect(migration.down(runner)).rejects.toMatchObject({
        code: '23514',
      });
    } finally {
      await runner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await runner.release();
      await db.destroy();
    }
  },
);
