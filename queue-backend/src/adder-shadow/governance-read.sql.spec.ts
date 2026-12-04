import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commitStep, initShadow } from './shadow-store';
import {
  governanceFixture,
  identityVectors,
  readFixture as f,
} from './governance-read.fixtures';
import {
  initGovernanceReads,
  readGovernance,
  refreshGovernanceSummary,
  relationshipQuery,
  lineageQuery,
} from './governance-read';

const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)(
  'governance reads on an isolated canonical shadow',
  () => {
    let db: DataSource;
    const s = `read_t${randomBytes(5).toString('hex')}`;
    const params = {
      slot: f.first.slot,
      stakeCredential: f.stake,
      search: '',
      limit: 50,
    };
    const apply = (second = false) =>
      commitStep(db, s, {
        kind: 'forward',
        block: second ? f.second : f.first,
        governance: [governanceFixture(second ? f.second : f.first, second)],
        position: second ? '2' : '1',
      });
    beforeAll(async () => {
      db = await new DataSource({ type: 'postgres', url }).initialize();
      await initShadow(db, s, 2, f.start);
      await initGovernanceReads(db, s);
      await apply();
    });
    afterAll(async () => {
      if (db?.isInitialized) {
        await db.query<Record<string, unknown>[]>(`DROP SCHEMA ${s} CASCADE`);
        await db.destroy();
      }
    });

    it('uses the same checksum/hash-validated identity rules in SQL and the columnar projector', async () => {
      for (const v of identityVectors()) {
        const damaged = v.id.slice(0, -1) + (v.id.endsWith('q') ? 'p' : 'q');
        expect(
          await db.query<{ key: string | null }[]>(
            `SELECT ${s}.read_drep_identity($1,$2) AS key`,
            [damaged, v.hash],
          ),
        ).toEqual([{ key: null }]);

        expect(
          await db.query<{ key: string }[]>(
            `SELECT ${s}.read_drep_identity($1,$2) AS key`,
            [v.id, v.hash],
          ),
        ).toEqual([{ key: v.key }]);
        expect(
          await db.query<{ key: string | null }[]>(
            `SELECT ${s}.read_drep_identity($1,$2) AS key`,
            [v.id, '00'.repeat(28)],
          ),
        ).toEqual([{ key: null }]);
      }
    });

    it('preserves multiple proposals/votes, all certificate families, precise deposits and metadata provenance', async () => {
      expect(
        await db.query<Record<string, unknown>[]>(
          `SELECT deposit::text, anchor_url FROM ${s}.proposals ORDER BY proposal_index`,
        ),
      ).toEqual([
        { deposit: f.amount, anchor_url: 'ipfs://proposal' },
        { deposit: f.amount, anchor_url: 'ipfs://proposal' },
      ]);
      expect(
        await db.query<Record<string, unknown>[]>(`SELECT * FROM ${s}.votes`),
      ).toHaveLength(6);
      expect(
        await db.query<Record<string, unknown>[]>(
          `SELECT * FROM ${s}.drep_certificates`,
        ),
      ).toHaveLength(3);
      expect(
        await db.query<Record<string, unknown>[]>(
          `SELECT * FROM ${s}.committee_certificates`,
        ),
      ).toHaveLength(1);
      const result = await readGovernance(db, s, params);
      expect(result.answers.directory).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            drep_id: f.key,
            certificate_type: 'Update',
            delegators: '1',
            anchor_url: 'ipfs://updated',
          }),
          expect.objectContaining({ drep_id: f.script, delegators: '0' }),
        ]),
      );
      const q = relationshipQuery(s);
      expect(
        await db.query<Record<string, unknown>[]>(q, [f.stake, f.first.slot]),
      ).toEqual([
        expect.objectContaining({
          drep_id: f.key,
          vote: 'Yes',
          proposal_index: 0,
        }),
        expect.objectContaining({
          drep_id: f.key,
          vote: 'Yes',
          proposal_index: 1,
        }),
      ]);
    });

    it('answers summaries at their own point, rejects staleness and preserves historical redelegation semantics', async () => {
      await refreshGovernanceSummary(db, s);
      expect(await readGovernance(db, s, params, true)).toEqual(
        await readGovernance(db, s, params),
      );
      await apply(true);
      const next = { ...params, slot: f.second.slot };
      await db.query(`CREATE FUNCTION ${s}.fail_summary() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected summary checkpoint failure'; END $$;
      CREATE TRIGGER fail_summary BEFORE INSERT OR UPDATE ON ${s}.read_checkpoint FOR EACH ROW EXECUTE FUNCTION ${s}.fail_summary()`);
      await expect(refreshGovernanceSummary(db, s)).rejects.toThrow(
        'injected summary checkpoint failure',
      );
      expect(
        await db.query<{ certificate_type: string }[]>(
          `SELECT certificate_type FROM ${s}.read_dreps WHERE drep_id=$1`,
          [f.key],
        ),
      ).toEqual([{ certificate_type: 'Update' }]);
      await db.query(`DROP TRIGGER fail_summary ON ${s}.read_checkpoint`);

      await expect(readGovernance(db, s, next, true)).rejects.toThrow(
        /summary.*point/,
      );
      expect(
        (await readGovernance(db, s, params)).answers.proposalVotes,
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            voter_type: 'DRep',
            vote: 'Yes',
            count: '1',
          }),
        ]),
      );
      expect(
        await db.query<Record<string, unknown>[]>(relationshipQuery(s), [
          f.stake,
          f.second.slot,
        ]),
      ).toEqual([]); // script target must not alias key voter
      // Grouped delegator counts follow the redelegation to the script DRep.
      expect(
        (await readGovernance(db, s, next)).answers.directory.map((r) => [
          r.drep_id,
          r.delegators,
        ]),
      ).toEqual(
        expect.arrayContaining([
          [f.key, '0'],
          [f.script, '1'],
        ]),
      );
      const history = (await readGovernance(db, s, next)).answers
        .delegationHistory;
      expect(history.map((r) => r.drep_type)).toEqual([
        'KeyHash',
        'ScriptHash',
      ]);
      expect(history[1]).toMatchObject({
        deposit: f.amount,
        pool_key_hash: 'ef'.repeat(28),
      });
      await refreshGovernanceSummary(db, s);
      expect(await readGovernance(db, s, next, true)).toEqual(
        await readGovernance(db, s, next),
      );
    });

    it('traverses prior actions, reports missing links and terminates cycles', async () => {
      const q = lineageQuery(s);
      const rows = await db.query<Record<string, unknown>[]>(q, [
        f.action,
        1,
        f.second.slot,
        10,
      ]);
      expect(rows.map((r) => r.proposal_index)).toEqual([1, 0]);
      await db.query<Record<string, unknown>[]>(
        `UPDATE ${s}.proposals SET action_data=$1 WHERE proposal_index=0`,
        [
          {
            newConstitution: {
              prevActionId: { transactionId: f.action, govActionIdx: 1 },
            },
          },
        ],
      );
      const cycle = await db.query<Record<string, unknown>[]>(q, [
        f.action,
        1,
        f.second.slot,
        10,
      ]);
      expect(cycle).toHaveLength(3);
      expect(cycle[2].cycle).toBe(true);
      await db.query<Record<string, unknown>[]>(
        `UPDATE ${s}.proposals SET action_data=$1 WHERE proposal_index=0`,
        [
          {
            newConstitution: {
              prevActionId: { transactionId: 'aa'.repeat(32), govActionIdx: 3 },
            },
          },
        ],
      );
      const missing = await db.query<Record<string, unknown>[]>(q, [
        f.action,
        1,
        f.second.slot,
        10,
      ]);
      expect(missing[missing.length - 1].missing).toBe(true);
      await db.query<Record<string, unknown>[]>(
        `UPDATE ${s}.proposals SET action_data='{}' WHERE proposal_index=0`,
      );
    });

    it('rollback/reapplication and duplicate delivery converge, without stale summaries or vote double counts', async () => {
      await commitStep(db, s, {
        kind: 'backward',
        point: f.first,
        position: '3',
      });
      await expect(readGovernance(db, s, params, true)).rejects.toThrow(
        /summary.*point/,
      );
      await refreshGovernanceSummary(db, s);
      expect(
        (await readGovernance(db, s, params, true)).answers.delegationHistory,
      ).toHaveLength(1);
      await apply(true);
      await apply(true);
      await refreshGovernanceSummary(db, s);
      const result = await readGovernance(
        db,
        s,
        { ...params, slot: f.second.slot },
        true,
      );
      expect(result.answers.proposalVotes).toHaveLength(6);
      expect(
        result.answers.proposalVotes.every(
          (r) => r.vote === 'No' && r.count === '1',
        ),
      ).toBe(true);
      expect(result.answers.delegationHistory).toHaveLength(2);
      await expect(
        readGovernance(db, s, { ...params, slot: f.second.slot + 1 }),
      ).rejects.toThrow(/canonical/);
      await expect(initGovernanceReads(db, 'public')).rejects.toThrow(/unsafe/);
    });
  },
);
