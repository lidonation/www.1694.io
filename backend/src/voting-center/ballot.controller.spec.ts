import type { Server } from 'node:http';
import request from 'supertest';
import { createValidationTestApp } from '../../test/helpers/validation-test-app';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { expect, test, vi } from 'vitest';
import type { Request } from 'express';
import { BallotController } from './ballot.controller';
import { BallotService } from './ballot.service';
import { ballotChoice, type BallotEntry } from './ballot.contract';

const action = `${'a'.repeat(64)}#0`;
const value = {
  choice: 'yes' as const,
  rationale: null,
  includeSurvey: true,
  inBallot: true,
};
test('ballot uses the authenticated credential/role, never a body identity, across sessions', async () => {
  const identity = { role: 'drep', credential: 'drep1' };
  const read = vi.fn().mockResolvedValue({
    entries: [{ action, ...value, removedReason: null }],
  });
  const save = vi.fn().mockResolvedValue(undefined);
  const require = vi.fn().mockResolvedValue(identity);
  const controller = new BallotController(
    { require } as never,
    { read, save } as never,
  );
  const one = { query: { credential: 'drep1' } } as unknown as Request,
    two = { query: { credential: 'drep1' } } as unknown as Request;
  expect(await controller.read(one)).toEqual(await controller.read(two));
  await controller.save(action, value, one);
  expect(save).toHaveBeenCalledWith(identity, action, value);
  expect(require).toHaveBeenCalledWith(one);
  expect(
    ballotChoice.safeParse({ ...value, credential: 'another' }).success,
  ).toBe(false);
});
test('expired actions leave the ballot with a reason; unavailable chain data never silently removes them', async () => {
  const db = {
    query: vi
      .fn<(sql: string, parameters: unknown[]) => Promise<BallotEntry[]>>()
      .mockResolvedValue([
        {
          action,
          ...value,
          rationaleDraft: null,
          rationaleChecklist: null,
          removedReason: null,
        },
      ]),
  };
  const gateway = {
    openActions: vi.fn().mockResolvedValue([]),
    byIds: vi.fn().mockResolvedValue(new Map()),
  };
  const service = new BallotService(
    db as never,
    { currentEpoch: () => Promise.resolve(10) } as never,
    gateway as never,
  );
  expect(await service.read({ role: 'drep', credential: 'one' })).toEqual({
    entries: [
      {
        action,
        ...value,
        inBallot: false,
        rationaleDraft: null,
        rationaleChecklist: null,
        removedReason: 'closed',
      },
    ],
  });
  expect(
    db.query.mock.calls.every(
      (call) => call[1]?.[0] === 'drep' && call[1]?.[1] === 'one',
    ),
  ).toBe(true);
  gateway.openActions.mockRejectedValueOnce(new Error('offline'));
  await expect(
    service.read({ role: 'drep', credential: 'two' }),
  ).rejects.toThrow('offline');
  db.query.mockClear();
  gateway.byIds.mockRejectedValueOnce(new Error('offline'));
  await expect(
    service.read({ role: 'drep', credential: 'two' }),
  ).rejects.toThrow('offline');
  expect(db.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE'))).toBe(
    false,
  );
});

test('unauthenticated or wrong-role requests cannot read or change a ballot', async () => {
  const read = vi.fn(),
    save = vi.fn();
  const require = vi.fn().mockRejectedValue(new Error('wrong_governance_role'));
  const controller = new BallotController(
    { require } as never,
    { read, save } as never,
  );
  await expect(controller.read({} as Request)).rejects.toThrow(
    'wrong_governance_role',
  );
  await expect(controller.save(action, value, {} as Request)).rejects.toThrow(
    'wrong_governance_role',
  );
  expect(read).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

test('a stale tab cannot use a newly switched session to change another credential ballot', async () => {
  const read = vi.fn(),
    save = vi.fn();
  const controller = new BallotController(
    {
      require: () => Promise.resolve({ role: 'drep', credential: 'new' }),
    } as never,
    { read, save } as never,
  );
  const request = { query: { credential: 'old' } } as unknown as Request;
  await expect(controller.read(request)).rejects.toMatchObject({ status: 403 });
  await expect(controller.save(action, value, request)).rejects.toMatchObject({
    status: 403,
  });
  expect(read).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

test('validates writes and the expected session identity at the HTTP boundary', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  const app = await createValidationTestApp(BallotController, [
    {
      provide: GovernanceSessionService,
      useValue: {
        require: () => Promise.resolve({ role: 'drep', credential: 'drep1' }),
      },
    },
    {
      provide: BallotService,
      useValue: { save, read: () => Promise.resolve({ entries: [] }) },
    },
  ]);
  try {
    const path = `/voting-center/ballot/${encodeURIComponent(action)}?credential=drep1`;
    await request(app.getHttpServer() as Server)
      .put(path)
      .send({ ...value, choice: 'maybe' })
      .expect(400);
    await request(app.getHttpServer() as Server)
      .put(path)
      .send({ ...value, credential: 'other' })
      .expect(400);
    await request(app.getHttpServer() as Server)
      .get('/voting-center/ballot?credential=other')
      .expect(403);
    expect(save).not.toHaveBeenCalled();
    await request(app.getHttpServer() as Server)
      .put(path)
      .send(value)
      .expect(200);
    expect(save).toHaveBeenCalledWith(
      { role: 'drep', credential: 'drep1' },
      action,
      value,
    );
  } finally {
    await app.close();
  }
});

test.each(['spo', 'committee'])(
  'persists %s ballots under the verified role and credential',
  async (role) => {
    const identity = { role, credential: 'shared-key' };
    const require = vi.fn(async (_request: Request, requiredRole?: string) => {
      if (requiredRole && requiredRole !== role) throw new Error('wrong role');
      return identity;
    });
    const save = vi.fn();
    const controller = new BallotController(
      { require } as never,
      {
        save,
        read: vi.fn().mockResolvedValue({ entries: [] }),
      } as never,
    );
    const req = {
      query: { role, credential: identity.credential },
    } as unknown as Request;
    await controller.save(action, value, req);
    expect(save).toHaveBeenCalledWith(identity, action, value);
  },
);

test.each(['drep', 'spo', 'committee', 'delegator'])(
  'rejects a stale role tab even when the credential text matches: %s',
  async (role) => {
    const read = vi.fn();
    const controller = new BallotController(
      {
        require: vi.fn().mockResolvedValue({ role, credential: 'same' }),
      } as never,
      { read } as never,
    );
    const req = {
      query: { credential: 'same', role: role === 'spo' ? 'committee' : 'spo' },
    } as unknown as Request;
    await expect(controller.read(req)).rejects.toMatchObject({ status: 403 });
    expect(read).not.toHaveBeenCalled();
  },
);

test('committee rationale attachment uses the verified ballot and only accepts anchor fields', async () => {
  const identity = { role: 'committee', credential: 'seat1' };
  const attachRationale = vi.fn().mockResolvedValue(undefined);
  const app = await createValidationTestApp(BallotController, [
    {
      provide: GovernanceSessionService,
      useValue: { require: async () => identity },
    },
    {
      provide: BallotService,
      useValue: { attachRationale, read: async () => ({ entries: [] }) },
    },
  ]);
  try {
    const path = `/voting-center/ballot/${encodeURIComponent(action)}/rationale?role=committee&credential=seat1`;
    const server = app.getHttpServer() as Server;
    const body = {
      text: 'Because.',
      rationale: { url: 'ipfs://Qm' + 'a'.repeat(44), hash: 'b'.repeat(64) },
    };
    await request(server).put(path).send(body).expect(200);
    await request(server)
      .put(path)
      .send({ ...body, choice: 'yes' })
      .expect(400);
    expect(attachRationale).toHaveBeenCalledExactlyOnceWith(
      identity,
      action,
      body.text,
      body.rationale,
    );
  } finally {
    await app.close();
  }
});

test('rationale drafts use the session identity and a bounded text body', async () => {
  const saveRationaleDraft = vi.fn().mockResolvedValue(undefined);
  const app = await createValidationTestApp(BallotController, [
    {
      provide: GovernanceSessionService,
      useValue: {
        require: () => Promise.resolve({ role: 'drep', credential: 'drep1' }),
      },
    },
    {
      provide: BallotService,
      useValue: {
        saveRationaleDraft,
        read: () => Promise.resolve({ entries: [] }),
      },
    },
  ]);
  try {
    const path = (credential: string) =>
      `/voting-center/ballot/${encodeURIComponent(action)}/rationale-draft?credential=${credential}`;
    const server = app.getHttpServer() as Server;
    await request(server)
      .put(path('drep1'))
      .send({ text: 'Because.' })
      .expect(200);
    await request(server).put(path('other')).send({ text: 'x' }).expect(403);
    await request(server).put(path('drep1')).send({}).expect(400);
    await request(server)
      .put(path('drep1'))
      .send({ text: 'x'.repeat(10_001) })
      .expect(400);
    const checklist = {
      version: 1,
      actionType: 'info',
      include: true,
      answers: { 'info.scope': { mark: 'yes', comment: 'Fine.' } },
    };
    await request(server)
      .put(path('drep1'))
      .send({ text: '', checklist })
      .expect(200);
    await request(server)
      .put(path('drep1'))
      .send({ text: '', checklist: null })
      .expect(200);
    for (const bad of [
      { ...checklist, actionType: 'other' },
      { ...checklist, extra: true },
      { ...checklist, answers: { Scope: { mark: 'yes', comment: '' } } },
      { ...checklist, answers: { scope: { mark: 'maybe', comment: '' } } },
      {
        ...checklist,
        answers: { scope: { mark: null, comment: 'x'.repeat(2_001) } },
      },
      {
        ...checklist,
        answers: Object.fromEntries(
          Array.from({ length: 33 }, (_, i) => [
            `q.${'a'.repeat(i + 1)}`,
            { mark: null, comment: '' },
          ]),
        ),
      },
    ])
      await request(server)
        .put(path('drep1'))
        .send({ text: '', checklist: bad })
        .expect(400);
    expect(saveRationaleDraft.mock.calls).toEqual([
      [{ role: 'drep', credential: 'drep1' }, action, 'Because.', undefined],
      [{ role: 'drep', credential: 'drep1' }, action, '', checklist],
      [{ role: 'drep', credential: 'drep1' }, action, '', null],
    ]);
  } finally {
    await app.close();
  }
});
