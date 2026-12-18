import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { beforeAll, afterAll, expect, test } from 'vitest';
import { PersistentBallot1796426100000 } from '../migrations/1796426100000-PersistentBallot';
import { BallotRationaleDraft1797000600000 } from '../migrations/1797000600000-BallotRationaleDraft';
import { BallotRationaleChecklist1797001013000 } from '../migrations/1797001013000-BallotRationaleChecklist';
import { rationaleChecklist } from './ballot.contract';
import { BallotService } from './ballot.service';

const url = process.env.BALLOT_TEST_DB_URL;
const schema = `ballot_${randomUUID().replaceAll('-', '')}`;
let admin: DataSource, db: DataSource, service: BallotService;
let epoch = 10;
const action = `${'a'.repeat(64)}#0`;
const first = { role: 'spo', credential: 'one' };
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
    await new BallotRationaleChecklist1797001013000().up(runner);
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
      {
        action,
        ...value,
        rationaleDraft: null,
        rationaleChecklist: null,
        removedReason: null,
      },
    ]);
    expect(
      (await service.read({ role: 'pool', credential: 'one' })).entries,
    ).toEqual([]);
    expect(
      (await service.read({ role: 'drep', credential: 'one' })).entries,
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
    const voter = { role: 'spo', credential: 'three' };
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

test.skipIf(!url)(
  'a DRep vote enters the ballot only with a rationale, and one already there keeps its place',
  async () => {
    const voter = { role: 'drep', credential: 'five' };
    const entry = async () => (await service.read(voter)).entries[0];
    const checklist = (include: boolean, mark: 'yes' | null) => ({
      version: 1,
      actionType: 'treasury-withdrawal' as const,
      include,
      answers: { 'treasury-withdrawal.purpose': { mark, comment: '' } },
    });
    await service.save(voter, action, value);
    expect(await entry()).toMatchObject({ choice: 'yes', inBallot: false });
    await service.save(voter, action, value);
    expect((await entry()).inBallot).toBe(false);
    await service.saveRationaleDraft(voter, action, '   ');
    await service.save(voter, action, value);
    expect((await entry()).inBallot).toBe(false);

    await service.saveRationaleDraft(
      voter,
      action,
      '',
      checklist(false, 'yes'),
    );
    await service.save(voter, action, value);
    expect((await entry()).inBallot).toBe(false);
    await service.saveRationaleDraft(voter, action, '', checklist(true, null));
    await service.save(voter, action, value);
    expect((await entry()).inBallot).toBe(false);
    await service.saveRationaleDraft(voter, action, '', checklist(true, 'yes'));
    await service.save(voter, action, value);
    expect(await entry()).toMatchObject({
      inBallot: true,
      rationaleDraft: null,
      rationaleChecklist: checklist(true, 'yes'),
    });

    await service.save(voter, action, { ...value, inBallot: false });
    await service.saveRationaleDraft(voter, action, '', null);
    expect((await entry()).rationaleChecklist).toBeNull();
    await service.save(voter, action, value);
    expect((await entry()).inBallot).toBe(false);
    await service.saveRationaleDraft(voter, action, 'Because.');
    await service.save(voter, action, value);
    expect(await entry()).toMatchObject({
      inBallot: true,
      rationaleDraft: 'Because.',
    });

    // Entries put in the ballot before rationales were required stay there.
    const legacy = { role: 'drep', credential: 'six' };
    await db.query(
      `INSERT INTO voting_center_ballot (role, credential, action, choice, rationale, include_survey, in_ballot)
       VALUES ('drep', 'six', $1, 'yes', NULL, true, true)`,
      [action],
    );
    await service.save(legacy, action, { ...value, choice: 'no' });
    expect((await service.read(legacy)).entries[0]).toMatchObject({
      choice: 'no',
      inBallot: true,
    });
    await service.save(legacy, action, { ...value, inBallot: false });
    await service.save(legacy, action, value);
    expect((await service.read(legacy)).entries[0].inBallot).toBe(false);

    // A published anchor is a rationale, on a new entry or an existing one.
    const anchor = { url: 'ipfs://bafyexample', hash: 'b'.repeat(64) };
    const published = { role: 'drep', credential: 'published' };
    await service.save(published, action, { ...value, rationale: anchor });
    expect((await service.read(published)).entries[0].inBallot).toBe(true);
    await service.save(legacy, action, { ...value, rationale: anchor });
    expect((await service.read(legacy)).entries[0].inBallot).toBe(true);

    await service.save(published, action, {
      ...value,
      rationale: anchor,
      inBallot: false,
    });
    await service.save(published, action, value);
    expect((await service.read(published)).entries[0]).toMatchObject({
      rationale: null,
      inBallot: false,
    });

    const committee = { role: 'committee', credential: 'seat-two' };
    await service.save(committee, action, value);
    expect((await service.read(committee)).entries[0].inBallot).toBe(true);
  },
);

test.skipIf(!url)(
  'only marks on questions offered by this checklist count',
  async () => {
    const voter = { role: 'drep', credential: 'unknown' };
    await service.save(voter, action, value);
    for (const [version, id, expected] of [
      [1, 'info.scope', false],
      [1, 'treasury-withdrawal.purpose', false],
      [99, 'common.anchor', false],
      [1, 'common.anchor', true],
    ] as const) {
      await service.saveRationaleDraft(voter, action, '', {
        version,
        actionType: 'info',
        include: true,
        answers: { [id]: { mark: 'yes', comment: '' } },
      });
      await service.save(voter, action, value);
      expect((await service.read(voter)).entries[0].inBallot).toBe(expected);
    }
  },
);

test.skipIf(!url)(
  'keeps the checklist with the draft without touching the published anchor',
  async () => {
    const voter = { role: 'drep', credential: 'seven' };
    const anchor = { url: 'ipfs://bafyexample', hash: 'b'.repeat(64) };
    const checklist = {
      version: 2,
      actionType: 'info' as const,
      include: true,
      answers: { 'info.scope': { mark: 'unsure' as const, comment: 'Why?' } },
    };
    await service.save(voter, action, { ...value, inBallot: false });
    await service.saveRationaleDraft(voter, action, 'Because.', checklist);
    await service.save(voter, action, { ...value, rationale: anchor });
    await service.saveRationaleDraft(voter, action, 'Because.', {
      ...checklist,
      include: false,
    });
    expect((await service.read(voter)).entries[0]).toMatchObject({
      rationale: anchor,
      rationaleDraft: 'Because.',
      rationaleChecklist: { ...checklist, include: false },
    });
    await service.saveRationaleDraft(voter, action, 'Because.');
    expect((await service.read(voter)).entries[0].rationaleChecklist).toEqual({
      ...checklist,
      include: false,
    });
    await expect(
      db.query(
        `UPDATE voting_center_ballot SET rationale_checklist=$1::jsonb WHERE credential='seven'`,
        [JSON.stringify({ text: 'x'.repeat(600_000) })],
      ),
    ).rejects.toThrow();
  },
);

test.skipIf(!url)(
  'the checklist migration rolls back and reapplies on a ballot that has rows',
  async () => {
    const count = async () => {
      const [row] = await db.query<{ n: number }[]>(
        'SELECT count(*)::int AS n FROM voting_center_ballot',
      );
      return row.n;
    };
    const before = await count();
    expect(before).toBeGreaterThan(0);
    const runner = db.createQueryRunner();
    try {
      await new BallotRationaleChecklist1797001013000().down(runner);
      expect(await count()).toBe(before);
      await new BallotRationaleChecklist1797001013000().up(runner);
    } finally {
      await runner.release();
    }
    expect(
      (await service.read({ role: 'drep', credential: 'seven' })).entries[0]
        .rationaleChecklist,
    ).toBeNull();
  },
);

test.skipIf(!url)(
  'the largest checklist the API accepts fits the column',
  async () => {
    const voter = { role: 'drep', credential: 'largest' };
    await service.save(voter, action, { ...value, inBallot: false });
    const answers = Object.fromEntries(
      Array.from({ length: 32 }, (_, i) => [
        `q.${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}${'a'.repeat(96)}`,
        // Escapes to six bytes each: the most a code unit costs in the stored text.
        { mark: 'unsure' as const, comment: '\u0001'.repeat(2_000) },
      ]),
    );
    const checklist = rationaleChecklist.parse({
      version: 1,
      actionType: 'info',
      include: true,
      answers,
    });
    await service.saveRationaleDraft(voter, action, '', checklist);
    const [stored] = (await service.read(voter)).entries;
    expect(stored.rationaleChecklist).toEqual(checklist);
  },
);
