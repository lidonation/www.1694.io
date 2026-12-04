import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { commitStep, initShadow } from './shadow-store';
import {
  governanceFixture,
  readFixture as f,
} from './governance-read.fixtures';
import { initGovernanceReads, readGovernance } from './governance-read';
import {
  ClickHouseGovernance,
  rebuildGovernanceColumnar,
  compareGovernanceAnswers,
} from './governance-columnar';
const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const chUrl = process.env.ADDER_TEST_CLICKHOUSE_URL;
describe.skipIf(!url || !chUrl)(
  'immutable ClickHouse governance generations',
  () => {
    let db: DataSource;
    let ch: ClickHouseGovernance;
    const s = `column_t${randomBytes(5).toString('hex')}`;
    const p = {
      slot: f.first.slot,
      stakeCredential: f.stake,
      search: '',
      limit: 50,
    };
    beforeAll(async () => {
      db = await new DataSource({ type: 'postgres', url }).initialize();
      ch = new ClickHouseGovernance(chUrl, s);
      await ch.init();
      await initShadow(db, s, 2, f.start);
      await initGovernanceReads(db, s);
      await commitStep(db, s, {
        kind: 'forward',
        block: f.first,
        governance: [governanceFixture(f.first)],
        position: '1',
      });
    });
    afterAll(async () => {
      if (ch) await ch.drop();
      if (db?.isInitialized) {
        await db.query(`DROP SCHEMA ${s} CASCADE`);
        await db.destroy();
      }
    });
    it('answers equal PostgreSQL at a pinned point; partial build is never published', async () => {
      const generation = await rebuildGovernanceColumnar(db, s, ch);
      const expected = await readGovernance(db, s, p);
      const result = await ch.read(generation, p);
      expect(compareGovernanceAnswers(expected, result)).toBe(true);
      expect(
        compareGovernanceAnswers(expected, {
          ...result,
          point: { ...result.point, blockHash: 'wrong' },
        }),
      ).toBe(false);
      const changed = structuredClone(result);
      changed.answers.directory[0].delegators = '99';
      expect(compareGovernanceAnswers(expected, changed)).toBe(false);
      const partial = await ch.stage([]);
      await expect(ch.read(partial, p)).rejects.toThrow(/unpublished/);
      expect(await ch.read(generation, p)).toEqual(result);
      const failed = vi
        .spyOn(ch, 'publish')
        .mockRejectedValueOnce(new Error('sink unavailable before publish'));
      await expect(rebuildGovernanceColumnar(db, s, ch)).rejects.toThrow(
        'sink unavailable',
      );
      failed.mockRestore();
      expect(await ch.read(generation, p)).toEqual(result);
    });
    it('rebuild after vote changes, rollback and duplicate reapplication matches canonical answers', async () => {
      const first = await rebuildGovernanceColumnar(db, s, ch);
      await commitStep(db, s, {
        kind: 'forward',
        block: f.second,
        governance: [governanceFixture(f.second, true)],
        position: '2',
      });
      const second = await rebuildGovernanceColumnar(db, s, ch);
      const next = { ...p, slot: f.second.slot };
      expect(
        compareGovernanceAnswers(
          await readGovernance(db, s, next),
          await ch.read(second, next),
        ),
      ).toBe(true);
      expect(
        compareGovernanceAnswers(
          await readGovernance(db, s, next),
          await ch.read(first, p),
        ),
      ).toBe(false);
      await commitStep(db, s, {
        kind: 'backward',
        point: f.first,
        position: '3',
      });
      const reverted = await rebuildGovernanceColumnar(db, s, ch);
      expect(
        compareGovernanceAnswers(
          await readGovernance(db, s, p),
          await ch.read(reverted, p),
        ),
      ).toBe(true);
      await commitStep(db, s, {
        kind: 'forward',
        block: f.second,
        governance: [governanceFixture(f.second, true)],
        position: '4',
      });
      await commitStep(db, s, {
        kind: 'forward',
        block: f.second,
        governance: [governanceFixture(f.second, true)],
        position: '5',
      });
      const replay = await rebuildGovernanceColumnar(db, s, ch);
      expect(
        compareGovernanceAnswers(
          await readGovernance(db, s, next),
          await ch.read(replay, next),
        ),
      ).toBe(true);
    });
  },
);
