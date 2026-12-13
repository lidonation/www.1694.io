import { createHash } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import type { SignedInRequest } from '../../auth/session-cookie';
import { teamDraftCommand } from './team-membership.contract';
import { VotingCenterTeamController } from './team.controller';

const session = {
  stakeKey: 'verified-stake',
  sessionId: createHash('sha256').update('session-token').digest('hex'),
};
const req = {
  headers: { cookie: '__Host-session1694=session-token' },
  user: { stakeKey: session.stakeKey },
} as SignedInRequest;
const team = { network: 'preview', role: 'drep', credential: 'canonical' };
const action = `${'a'.repeat(64)}#1`;

test('derives the actor from the verified cookie, maps revision conflicts to 409, and refuses forged subject fields', async () => {
  const context = vi
    .fn()
    .mockResolvedValue({ team, subject: session.stakeKey });
  const conflict = {
    ok: false,
    reason: 'conflict',
    currentRevision: 7,
    currentAuthor: 'member',
    currentSavedAt: '2026-12-11T00:00:00Z',
  };
  const change = vi
    .fn()
    .mockResolvedValueOnce(conflict)
    .mockResolvedValueOnce({ ok: false, reason: 'forbidden' });
  const controller = new VotingCenterTeamController(
    { context } as never,
    { change } as never,
  );
  const command = {
    type: 'save',
    baseRevision: 1,
    choice: 'yes',
    rationale: 'why',
  } as const;
  expect(teamDraftCommand.parse(command)).toEqual(command);
  await expect(
    controller.change(req, 'raw', action, command),
  ).rejects.toMatchObject({ status: 409, response: conflict });
  expect(context).toHaveBeenCalledWith('raw', session, true);
  expect(change).toHaveBeenCalledWith(
    team,
    action,
    session.stakeKey,
    command,
    undefined,
  );
  await expect(
    controller.change(req, 'raw', action, command),
  ).rejects.toMatchObject({ status: 403 });
  expect(
    teamDraftCommand.safeParse({ ...command, subject: 'impersonate' }).success,
  ).toBe(false);
});
