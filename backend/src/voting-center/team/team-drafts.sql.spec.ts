import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { VotingCenterTeams1797000100000 } from '../../migrations/1797000100000-VotingCenterTeams';
import { TeamDraftStore } from './team-draft.store';

const url = process.env.TEAM_TEST_DB_URL;
const schema = `team_${randomUUID().replaceAll('-', '')}`;
const team = {
  network: 'preview',
  role: 'drep',
  credential: 'example',
} as const;
const other = { ...team, network: 'preprod' } as const;
const save = {
  type: 'save',
  baseRevision: 0,
  choice: 'yes',
  rationale: 'why',
} as const;
let root: DataSource, db: DataSource, store: TeamDraftStore;

beforeAll(async () => {
  if (!url) return;
  root = await new DataSource({ type: 'postgres', url }).initialize();
  await root.query(`CREATE SCHEMA ${schema}`);
  db = await new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  }).initialize();
  const runner = db.createQueryRunner();
  try {
    await new VotingCenterTeams1797000100000().up(runner);
  } finally {
    await runner.release();
  }
  store = new TeamDraftStore(db);
  for (const { network, role, credential } of [team, other]) {
    await db.query(
      'INSERT INTO voting_center_team (network, role, credential) VALUES ($1, $2, $3)',
      [network, role, credential],
    );
    await db.query(
      `INSERT INTO voting_center_team_member VALUES ($1, $2, $3, 'author', ARRAY['drafter']), ($1, $2, $3, 'reviewer', ARRAY['approver'])`,
      [network, role, credential],
    );
  }
});
afterAll(async () => {
  if (db?.isInitialized) await db.destroy();
  if (root?.isInitialized) {
    await root.query(`DROP SCHEMA ${schema} CASCADE`);
    await root.destroy();
  }
});

test.skipIf(!url)(
  'persists exactly one concurrent save; isolates networks and rejects outsiders without exposing conflict details',
  async () => {
    const action = 'concurrent';
    const results = await Promise.all([
      store.change(team, action, 'author', save),
      new TeamDraftStore(db).change(team, action, 'author', {
        ...save,
        choice: 'no',
      }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual(
      expect.objectContaining({
        ok: false,
        reason: 'conflict',
        currentRevision: 1,
      }),
    );
    expect(await store.read(team, action, 'reviewer')).toMatchObject({
      version: 1,
      revision: 1,
    });
    expect(await store.read(other, action, 'reviewer')).toBeNull();
    expect(await store.read(team, action, 'stranger')).toBeNull();
    expect(await store.change(team, action, 'stranger', save)).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(
      await db.query(
        'SELECT version FROM voting_center_team_draft_version WHERE action=$1',
        [action],
      ),
    ).toEqual([{ version: 1 }]);
  },
);

test.skipIf(!url)(
  'keeps content versions through approval, then atomically discards a signing session on confirmed edits',
  async () => {
    const action = 'signing';
    const keys = [team.network, team.role, team.credential, action];
    await store.change(team, action, 'author', save);
    const send = { type: 'request-approval', baseRevision: 1 } as const;
    await store.change(team, action, 'author', send);
    const approve = { type: 'approve', baseRevision: 2 } as const;
    expect(await store.change(team, action, 'author', approve)).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    const approved = await store.change(team, action, 'reviewer', approve);
    expect(approved).toMatchObject({
      ok: true,
      draft: {
        revision: 3,
        version: 1,
        state: 'approved',
        approvals: ['reviewer'],
      },
    });
    if (!approved.ok) throw new Error('Expected approved draft');
    const tx = 'a'.repeat(64);
    await db.query(
      'INSERT INTO voting_center_team_signing (network, role, credential, action, tx_id) VALUES ($1, $2, $3, $4, $5)',
      [...keys, tx],
    );
    await db.query(
      'UPDATE voting_center_team_draft SET snapshot=$5 WHERE network=$1 AND role=$2 AND credential=$3 AND action=$4',
      [
        ...keys,
        { ...approved.draft, revision: 4, state: 'signing', signingTxId: tx },
      ],
    );
    const edit = {
      ...save,
      baseRevision: 4,
      choice: 'no',
      checklist: {
        version: 1,
        actionType: 'info',
        include: true,
        answers: { first: { mark: 'yes', comment: 'done' } },
      },
    } as const;
    expect(await store.change(team, action, 'author', edit)).toEqual({
      ok: false,
      reason: 'confirmation-required',
    });
    expect(
      await db.query(
        'SELECT state FROM voting_center_team_signing WHERE tx_id=$1',
        [tx],
      ),
    ).toEqual([{ state: 'collecting' }]);
    expect(
      await store.change(team, action, 'author', {
        ...edit,
        confirmReset: true,
      }),
    ).toMatchObject({
      ok: true,
      discardedTxId: tx,
      draft: {
        revision: 5,
        version: 2,
        approvals: [],
        checklist: edit.checklist,
      },
    });
    expect(
      await db.query(
        'SELECT state FROM voting_center_team_signing WHERE tx_id=$1',
        [tx],
      ),
    ).toEqual([{ state: 'discarded' }]);
    expect(
      await db.query(
        "SELECT version, snapshot->>'choice' AS choice FROM voting_center_team_draft_version WHERE action=$1 ORDER BY version",
        [action],
      ),
    ).toEqual([
      { version: 1, choice: 'yes' },
      { version: 2, choice: 'no' },
    ]);
  },
);

test.skipIf(!url)(
  'keeps the approved snapshot and history if a signing session cannot be discarded',
  async () => {
    const action = 'failed-discard';
    await store.change(team, action, 'author', save);
    await store.change(team, action, 'author', {
      type: 'request-approval',
      baseRevision: 1,
    });
    const approved = await store.change(team, action, 'reviewer', {
      type: 'approve',
      baseRevision: 2,
    });
    if (!approved.ok) throw new Error('Expected approved draft');
    const snapshot = {
      ...approved.draft,
      revision: 4,
      state: 'signing',
      signingTxId: 'b'.repeat(64),
    };
    await db.query(
      'UPDATE voting_center_team_draft SET snapshot=$5 WHERE network=$1 AND role=$2 AND credential=$3 AND action=$4',
      [team.network, team.role, team.credential, action, snapshot],
    );
    expect(
      await store.change(team, action, 'author', {
        ...save,
        baseRevision: 4,
        confirmReset: true,
      }),
    ).toEqual({ ok: false, reason: 'invalid-state' });
    expect(await store.read(team, action, 'author')).toEqual(snapshot);
    expect(
      await db.query(
        'SELECT revision, kind FROM voting_center_team_draft_event WHERE action=$1 ORDER BY revision',
        [action],
      ),
    ).toEqual([
      { revision: 1, kind: 'save' },
      { revision: 2, kind: 'request-approval' },
      { revision: 3, kind: 'approve' },
    ]);
  },
);
