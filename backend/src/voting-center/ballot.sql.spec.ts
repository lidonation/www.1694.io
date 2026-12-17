import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { beforeAll, afterAll, expect, test } from 'vitest';
import { PersistentBallot1796426100000 } from '../migrations/1796426100000-PersistentBallot';
import { BallotRationaleDraft1797000600000 } from '../migrations/1797000600000-BallotRationaleDraft';
import { BallotService } from './ballot.service';

const url = process.env.BALLOT_TEST_DB_URL;
const schema = `ballot_${randomUUID().replaceAll('-', '')}`;
let admin: DataSource, db: DataSource, service: BallotService;
let epoch = 10;
const action = `${'a'.repeat(64)}#0`;
const first = { role: 'drep', credential: 'one' };
const gatewayAction = (n: number, lifecycle: Record<string, number> = {}) => ({
  tx_hash: n.toString(16).padStart(64, 'a'),
  cert_index: 0,
  expiration: 10,
  enacted_epoch: null,
  ratified_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  ...lifecycle,
});
let open = [gatewayAction(10)];
const history = new Map<string, ReturnType<typeof gatewayAction>>();
const value = {
  choice: 'yes' as const,
  rationale: null,
  includeSurvey: true,
  inBallot: true,
};
beforeAll(async () => {
  if (!url) return;
  admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query(`CREATE SCHEMA ${schema}`);
  db = await new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  }).initialize();
  const runner = db.createQueryRunner();
  try {
    await new PersistentBallot1796426100000().up(runner);
    await new BallotRationaleDraft1797000600000().up(runner);
  } finally {
    await runner.release();
  }
  service = new BallotService(
    db,
    { currentEpoch: () => Promise.resolve(epoch) } as never,
    {
      openActions: () => Promise.resolve(open),
      byIds: (refs: string[]) =>
        Promise.resolve(
          new Map(
            refs.flatMap((ref) => {
              const known = history.get(ref);
              return known ? [[ref, known]] : [];
            }),
          ),
        ),
    } as never,
  );
});
afterAll(async () => {
  if (db?.isInitialized) await db.destroy();
  if (admin?.isInitialized) {
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.destroy();
  }
});
test.skipIf(!url)(
  'persists across service/session instances; isolates roles and credentials; CAS removal preserves newer choices; expiry and deletion give reasons',
  async () => {
    await service.save(first, action, value);
    expect((await service.read(first)).entries).toEqual([
      { action, ...value, rationaleDraft: null, removedReason: null },
    ]);
    expect(
      (await service.read({ role: 'pool', credential: 'one' })).entries,
    ).toEqual([]);
    expect(
      (await service.read({ role: 'drep', credential: 'two' })).entries,
    ).toEqual([]);
    await service.save(first, action, { ...value, choice: 'no' });
    await service.removeMatching(first, action, value);
    expect((await service.read(first)).entries[0]).toMatchObject({
      choice: 'no',
      inBallot: true,
    });
    await service.removeMatching(
      first,
      action,
      { ...value, choice: 'no' },
      true,
    );
    expect((await service.read(first)).entries[0]).toMatchObject({
      choice: 'no',
      inBallot: false,
      removedReason: 'draft_deleted',
    });
    await service.save(first, action, value);
    epoch = 11;
    expect((await service.read(first)).entries[0]).toMatchObject({
      inBallot: false,
      removedReason: 'closed',
    });
    await expect(service.save(first, action, value)).rejects.toMatchObject({
      status: 404,
    });
  },
);

test.skipIf(!url)(
  'never stores a new row for an action that is not open, and names enacted and dropped actions when they leave',
  async () => {
    const voter = { role: 'drep', credential: 'three' };
    const closed = `${'f'.repeat(64)}#0`;
    await expect(
      service.save(voter, closed, { ...value, inBallot: false }),
    ).rejects.toMatchObject({ status: 404 });
    expect(
      await db.query('SELECT 1 FROM voting_center_ballot WHERE credential=$1', [
        'three',
      ]),
    ).toEqual([]);
    epoch = 10;
    const enacted = gatewayAction(1);
    const dropped = gatewayAction(2);
    const expired = gatewayAction(3);
    open = [gatewayAction(10), enacted, dropped, expired];
    for (const item of [enacted, dropped, expired])
      await service.save(voter, `${item.tx_hash}#0`, value);
    open = [gatewayAction(10)];
    history.set(`${enacted.tx_hash}#0`, { ...enacted, enacted_epoch: 10 });
    history.set(`${dropped.tx_hash}#0`, { ...dropped, dropped_epoch: 10 });
    const reasons = Object.fromEntries(
      (await service.read(voter)).entries.map((entry) => [
        entry.action,
        entry.removedReason,
      ]),
    );
    expect(reasons).toEqual({
      [`${enacted.tx_hash}#0`]: 'enacted',
      [`${dropped.tx_hash}#0`]: 'dropped',
      [`${expired.tx_hash}#0`]: 'closed',
    });
    expect(
      (await service.read(voter)).entries.map((entry) => entry.removedReason),
    ).toEqual(['enacted', 'dropped', 'closed']);
    await service.save(voter, `${enacted.tx_hash}#0`, {
      ...value,
      choice: 'no',
      inBallot: false,
    });
    expect((await service.read(voter)).entries[0]).toMatchObject({
      choice: 'no',
      inBallot: false,
      removedReason: null,
    });
  },
);

test.skipIf(!url)(
  'attaches a committee rationale without replacing a newer vote',
  async () => {
    const voter = { role: 'committee', credential: 'rationale-seat' };
    const anchor = { url: 'ipfs://bafyexample', hash: 'b'.repeat(64) };
    await service.save(voter, action, {
      ...value,
      choice: 'no',
      includeSurvey: false,
    });
    await service.saveRationaleDraft(voter, action, 'Current draft');
    await expect(
      service.attachRationale(voter, action, 'Earlier draft', anchor),
    ).rejects.toMatchObject({ status: 409 });
    expect((await service.read(voter)).entries[0].rationale).toBeNull();
    await service.attachRationale(voter, action, 'Current draft', anchor);
    expect((await service.read(voter)).entries[0]).toMatchObject({
      choice: 'no',
      includeSurvey: false,
      inBallot: true,
      rationale: anchor,
    });
    await service.removeMatching(voter, action, {
      ...value,
      choice: 'no',
      includeSurvey: false,
      rationale: anchor,
    });
    await expect(
      service.attachRationale(voter, action, 'Current draft', anchor),
    ).rejects.toMatchObject({ status: 409 });
    expect((await service.read(voter)).entries[0].inBallot).toBe(false);
  },
);

test.skipIf(!url)(
  'keeps a rationale draft with the ballot entry and drops an anchor that no longer matches it',
  async () => {
    const voter = { role: 'drep', credential: 'four' };
    const anchor = { url: 'ipfs://bafyexample', hash: 'b'.repeat(64) };
    await expect(
      service.saveRationaleDraft(voter, action, 'Too early'),
    ).rejects.toMatchObject({ status: 404 });
    await service.save(voter, action, { ...value, rationale: anchor });
    await service.saveRationaleDraft(voter, action, 'Because.');
    expect((await service.read(voter)).entries[0]).toMatchObject({
      rationaleDraft: 'Because.',
      rationale: null,
    });
    await service.save(voter, action, { ...value, rationale: anchor });
    await service.saveRationaleDraft(voter, action, 'Because.');
    expect((await service.read(voter)).entries[0]).toMatchObject({
      rationaleDraft: 'Because.',
      rationale: anchor,
    });
    await service.save(voter, action, { ...value, choice: 'no' });
    expect((await service.read(voter)).entries[0].rationaleDraft).toBe(
      'Because.',
    );
    await service.saveRationaleDraft(voter, action, '   ');
    expect((await service.read(voter)).entries[0].rationaleDraft).toBeNull();
    await expect(
      db.query(
        `UPDATE voting_center_ballot SET rationale_draft=$1 WHERE credential='four'`,
        ['x'.repeat(10_001)],
      ),
    ).rejects.toThrow();
  },
);
